// Connects everything: input (the mic button / typing or Wispr Flow / the "Try these" list)
// → engine → store effects → card + spoken read-back → listen for "haan".
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { EngineState, initialEngine, Input, Reply } from './core/engine';
import { saathiStep } from './core/work';
import { prepare } from './core/prepare';
import { aiReady, aiUnderstand, AiContext } from './core/ai';
import { afterAi, lost } from './core/aiStep';
import { tradeOf } from './core/trades';
import { ShopData } from './core/types';


function aiContext(d: ShopData, asking?: string): AiContext {
  const t = tradeOf(d.profile?.trade);
  return {
    trade: d.profile?.description || t.short,
    customers: d.customers.map((c) => c.name),
    suppliers: d.suppliers.map((x) => x.name),
    services: [...t.services.map((x) => x.name), ...d.products.slice(0, 30).map((p) => p.name)],
    asking,
    today: new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  };
}
import { msg, spoken } from './core/lang/messages';
import { compilePack } from './core/lang/front';
import { PackLang, PACKS } from './core/lang/packs';
import { Source } from './core/types';
import { store, useShop } from './store';
import { speak, stopSpeaking, warmSpeech } from './voice/speak';
import { builtInSupported, checkPack } from './voice/builtin';
import { declineOffer, HeardBy, MicOutcome, useHoldToTalk } from './voice/mic';
import { openWhatsApp, statementText } from './statement';
import { corrected, micPressed, turn as pilotTurn } from './pilot';
import { checkWispr, wisprAvailable, wisprTranscribe } from './voice/wispr';

export interface QueuedItem { id: string; at: number; text?: string; blob?: Blob; source?: Source }

export interface Assistant {
  reply: Reply | null;
  heardBy?: HeardBy;      // set when the last sentence was spoken; browser/cloud = the sound left the phone
  busy: boolean;
  engine: EngineState;
  undo: { ids: string[]; until: number } | null;
  queue: QueuedItem[];
  locked: boolean;
  mic: ReturnType<typeof useHoldToTalk>;
  listenWindowUntil: number;
  send: (text: string, source: Source, alternatives?: string[], via?: 'mic' | 'typed' | 'tap') => void;
  raw: (input: Input) => void;
  doUndo: () => void;
  dismiss: () => void;
  queueOffline: (item: Omit<QueuedItem, 'id' | 'at'>) => void;
  focusTick: number;
  /** Claude is working out a sentence the rules did not understand. */
  aiThinking: boolean;
  /** The mic was tapped, but nothing here can hear yet: offer the download. */
  voiceSetup: boolean;
  closeVoiceSetup: () => void;
}

const QUEUE_KEY = 'saathi:queue';
function loadQueue(): QueuedItem[] {
  try { const q = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]'); return Array.isArray(q) ? q.filter((x) => typeof x?.text === 'string') : []; } catch { return []; }
}

export const AssistantContext = createContext<Assistant | null>(null);
export const useAssistantCtx = () => useContext(AssistantContext)!;

export function useAssistant(opts: { locked: boolean; surface: Source; onNavigate: (customerId: string) => void; onTodos?: () => void; onDeliveries?: () => void; onCollect?: () => void }): Assistant {
  const [engine, setEngine] = useState<EngineState>(() => initialEngine(store.get().settings.lang));
  const engineRef = useRef(engine);
  const [reply, setReply] = useState<Reply | null>(null);
  const [heardBy, setHeardBy] = useState<HeardBy | undefined>(); // who turned the last spoken sentence into words
  const [undo, setUndo] = useState<Assistant['undo']>(null);
  const [queue, setQueue] = useState<QueuedItem[]>(loadQueue);
  const [busy, setBusy] = useState(false);
  const [listenWindowUntil, setListenWindowUntil] = useState(0);
  const [focusTick, setFocusTick] = useState(0);
  const [voiceSetup, setVoiceSetup] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const lastVia = useRef<'mic' | 'text'>('text');
  const lang = useShop().settings.lang;
  const turn = useRef(0); // a newer turn makes the end of an older read-back irrelevant
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const run = useCallback((input0: Input, via: 'mic' | 'text') => {
    lastVia.current = via;
    const mine = ++turn.current;
    store.sync();
    const d = store.get();
    // Hindi letters → Hinglish, everywhere: the card, the saved notes and to-dos, the "heard" line
    const names = [...d.customers, ...d.suppliers];
    const input: Input = input0.kind === 'text' && d.settings.script !== 'devanagari'
      ? { ...input0, text: prepare(input0.text, names), alternatives: input0.alternatives?.map((a) => prepare(a, names)) }
      : input0;
    const ctx = { ...d, locked: optsRef.current.locked, lockedBalance: d.settings.lockedBalance, preferred: d.settings.lang };
    if (engineRef.current.phase.k === 'idle' && !engineRef.current.work) engineRef.current = { ...engineRef.current, lang: d.settings.lang };
    const startsFlow = engineRef.current.phase.k === 'idle' && !engineRef.current.work;
    const before = engineRef.current;
    const res0 = saathiStep(before, input, ctx);
    // Not understood: Claude (if the owner has set it up) rewrites the sentence in the
    // engine's own words, and the engine tries again. Nothing is saved by Claude itself.
    if (input.kind === 'text' && lost(res0.reply) && aiReady()) {
      setAiThinking(true);
      setReply({ lang: res0.reply.lang, tone: 'info', text: 'Samajh raha hoon…', en: 'Working it out…', heard: input.text });
      const asking = before.phase.k !== 'idle' ? before.card?.en : undefined;
      aiUnderstand(input.text, input.alternatives ?? [], aiContext(d, asking)).then((o) => {
        if (mine !== turn.current) return; // something newer was said meanwhile
        setAiThinking(false);
        const res = afterAi(before, input, { ...ctx, ...store.get() }, res0, o);
        commit(res, startsFlow, via, mine, d);
      });
      return;
    }
    commit(res0, startsFlow, via, mine, d);
  }, []);

  const commit = useCallback((res: ReturnType<typeof saathiStep>, startsFlow: boolean, via: 'mic' | 'text', mine: number, d: ReturnType<typeof store.get>) => {
    engineRef.current = res.state;
    setEngine(res.state);
    if (res.effects.length) store.apply(res.effects);
    const r = res.reply;
    setReply(r);
    pilotTurn({ startsFlow, via, lang: r.lang, asked: r.tone === 'ask', savedMoney: res.effects.some((e) => e.type === 'ledger'), over: res.state.phase.k === 'idle' });
    if (res.effects.some((e) => e.type === 'reverse')) corrected();
    // a new question must never stand next to the last entry's "Saved"
    if (r.tone === 'confirm' || r.tone === 'ask') setUndo(null);
    if (r.savedIds?.length) setUndo({ ids: r.savedIds, until: Date.now() + 10000 });
    if (r.openDeliveries) optsRef.current.onDeliveries?.();
    if (r.openTodos) optsRef.current.onTodos?.();
    if (r.navigate) optsRef.current.onNavigate(r.navigate);
    const phoneOf = (id?: string) => store.get().customers.find((c) => c.id === id)?.phone;
    if (r.share) { openWhatsApp(statementText(store.get(), r.share, r.lang), phoneOf(r.share)); store.log('share_statement', d.customers.find((c) => c.id === r.share)?.name, optsRef.current.surface); }
    if (r.openCollect) optsRef.current.onCollect?.();
    if (r.shareText) { openWhatsApp(r.shareText, phoneOf(r.shareTo)); store.log('share_upi', r.shareText.match(/am=([\d.]+)/)?.[1], optsRef.current.surface); }

    const awaitingAnswer = r.tone === 'confirm' || r.tone === 'ask';
    if (!awaitingAnswer) setListenWindowUntil(0);
    const afterSpeech = () => {
      if (!awaitingAnswer || mine !== turn.current) return;
      // the mic reopens for 5 s; the ✓/✗ buttons stay visible either way
      setListenWindowUntil(Date.now() + 5000);
      setFocusTick((t) => t + 1); // refocus the Flow box so the reply can be dictated
      if (lastVia.current === 'mic') micRef.current?.listenFor(5000);
    };
    if (store.get().settings.speak && r.speech) speak(r.speech, r.lang).then(afterSpeech);
    else afterSpeech();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { checkWispr(); }, []);

  // find out early what has been downloaded, so the first tap on the mic has no delay
  useEffect(() => { if (builtInSupported()) checkPack(lang); }, [lang]);
  const speakOn = useShop().settings.speak;
  useEffect(() => { if (speakOn && builtInSupported()) checkPack('voice').then(() => { if (lang === 'hi' || lang === 'en') warmSpeech(); }); }, [speakOn, lang]);

  // build the language's dictionary before the first sentence needs it
  useEffect(() => {
    if (!(lang in PACKS)) return;
    const t = setTimeout(() => compilePack(lang as PackLang), 300);
    return () => clearTimeout(t);
  }, [lang]);

  // Locking or unlocking drops whatever was on the screen: a balance must not stay
  // visible on the lock screen, and a pending question must not be answered there.
  useEffect(() => {
    turn.current++;
    stopSpeaking();
    micRef.current?.cancel();
    engineRef.current = initialEngine(store.get().settings.lang);
    setEngine(engineRef.current);
    setReply(null);
    setUndo(null);
    setListenWindowUntil(0);
  }, [opts.locked]);

  const onMic = useCallback(async (o: MicOutcome) => {
    if (o.kind === 'setup') { setListenWindowUntil(0); setVoiceSetup(true); }
    else if (o.kind === 'none') setListenWindowUntil(0);
    else if (o.kind === 'text') {
      let text = o.text;
      // Wispr Flow API (if the server has a key) — better Hinglish + uses the shop's own words
      if (o.blob && wisprAvailable()) {
        const d = store.get();
        const dictionary = [...d.customers.flatMap((c) => [c.name, ...c.aliases]), ...d.products.flatMap((p) => p.aliases), ...d.learned.map((l) => l.word)];
        const w = await wisprTranscribe(o.blob, dictionary, d.settings.lang);
        if (w) text = w;
        setHeardBy(w ? 'cloud' : o.by);
      } else setHeardBy(o.by);
      if (!text) { run({ kind: 'audio_error', error: 'empty' }, 'mic'); return; }
      run({ kind: 'text', text, source: optsRef.current.surface, alternatives: text === o.text ? o.alternatives : undefined, via: 'mic' }, 'mic');
    } else if (o.kind === 'offline') queueOffline({ blob: o.blob });
    else {
      run({ kind: 'audio_error', error: o.error }, 'mic');
      if (o.offer) setVoiceSetup(true);
    }
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const mic = useHoldToTalk(onMic, lang);
  useEffect(() => { if (mic.listening) micPressed(); }, [mic.listening]);
  const micRef = useRef(mic);
  micRef.current = mic;

  const say = useCallback((key: string) => {
    const l = store.get().settings.lang;
    turn.current++;
    // a read-back that is waiting for an answer must stay on the screen
    setReply((old) => (engineRef.current.phase.k === 'idle' || !old ? { lang: l, tone: 'info', text: msg(l, key), en: msg('en', key) } : { ...old, text: `${msg(l, key)} ${engineRef.current.card?.text ?? old.text}`, en: `${msg('en', key)} ${engineRef.current.card?.en ?? old.en}` }));
    if (store.get().settings.speak) speak(spoken(l, key), l);
  }, []);

  const queueOffline = useCallback((item: Omit<QueuedItem, 'id' | 'at'>) => {
    setQueue((q) => [...q, { source: optsRef.current.surface, ...item, id: Math.random().toString(36).slice(2), at: Date.now() }]);
    say('offline');
  }, []);

  const queueRef = useRef(queue);
  queueRef.current = queue;
  useEffect(() => {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.filter((q) => q.text))); } catch { /* ignore */ }
  }, [queue]);

  // back online → ask about queued items one by one, whenever nothing else is being asked
  useEffect(() => {
    if (!queue.length) return;
    const drain = async () => {
      const item = queueRef.current[0];
      if (!item || !navigator.onLine || engineRef.current.phase.k !== 'idle' || engineRef.current.work) return;
      const rest = queueRef.current.filter((x) => x !== item);
      queueRef.current = rest; // taken: the next tick must not take it again
      setQueue(rest);
      const text = item.text ?? (item.blob ? await wisprTranscribe(item.blob, [], store.get().settings.lang) : null);
      if (text) run({ kind: 'text', text, source: item.source ?? optsRef.current.surface }, 'text');
      else say('sayAgain');
    };
    window.addEventListener('online', drain);
    const t = setInterval(drain, 1500);
    return () => { window.removeEventListener('online', drain); clearInterval(t); };
  }, [queue.length, run, say]);

  // expire the undo window
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), Math.max(0, undo.until - Date.now()));
    return () => clearTimeout(t);
  }, [undo]);

  const send = useCallback((text: string, source: Source, alternatives?: string[], via: 'mic' | 'typed' | 'tap' = 'typed') => {
    stopSpeaking();
    micRef.current?.cancel();
    setBusy(true);
    if (via !== 'mic') setHeardBy(undefined);
    run({ kind: 'text', text, source, alternatives, via }, 'text');
    setBusy(false);
  }, [run]);

  const doUndo = useCallback(() => {
    if (!undo) return;
    store.undoIds(undo.ids, optsRef.current.surface);
    corrected();
    setUndo(null);
    say('undone');
  }, [undo, say]);

  return {
    reply, heardBy, busy, engine, undo, queue, locked: opts.locked, mic, listenWindowUntil, focusTick, aiThinking,
    send, raw: (i) => run(i, 'text'), doUndo,
    dismiss: () => { turn.current++; stopSpeaking(); micRef.current?.cancel(); setReply(null); if (engineRef.current.phase.k !== 'idle' || engineRef.current.work) { engineRef.current = initialEngine(store.get().settings.lang); setEngine(engineRef.current); } setListenWindowUntil(0); },
    queueOffline, voiceSetup, closeVoiceSetup: () => { declineOffer(); setVoiceSetup(false); },
  };
}
