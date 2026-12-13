// Connects everything: input (the mic button / typing or Wispr Flow / the "Try these" list)
// → engine → store effects → card + spoken read-back → listen for "haan".
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { EngineState, initialEngine, Input, Page, Reply } from './core/engine';
import { saathiStep } from './core/work';
import { prepare } from './core/prepare';
import { mostSensible, tidied } from './core/sense';
import { msg, spoken } from './core/lang/messages';
import { compilePack } from './core/lang/front';
import { PackLang, PACKS } from './core/lang/packs';
import { Source } from './core/types';
import { store, useShop } from './store';
import { speak, stopSpeaking, warmSpeech } from './voice/speak';
import { builtInSupported, checkPack, downloadEars } from './voice/builtin';
import { BUNDLED } from './voice/modelStore';
import { native } from './voice/native';
import { readAgain, wordsOf } from './voice/readAgain';
import { HeardBy, MicOutcome, setOnlineSpeech, useHoldToTalk } from './voice/mic';
import { openWhatsApp, statementText } from './statement';
import { corrected, micPressed, turn as pilotTurn } from './pilot';
import { askGemini, geminiReady, setScene } from './voice/gemini';
import { toSentences, Understood } from './core/understand';
import { checkWispr, wisprAvailable, wisprTranscribe } from './voice/wispr';

export interface QueuedItem { id: string; at: number; text?: string; blob?: Blob; source?: Source; via?: 'mic' }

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

export function useAssistant(opts: { locked: boolean; surface: Source; onNavigate: (customerId: string) => void; onTodos?: () => void; onDeliveries?: () => void; onCollect?: () => void; onPage?: (p: Page) => void }): Assistant {
  const [engine, setEngine] = useState<EngineState>(() => initialEngine(store.get().settings.lang));
  const engineRef = useRef(engine);
  const [reply, setReply] = useState<Reply | null>(null);
  const replyRef = useRef(reply);
  replyRef.current = reply;
  const [heardBy, setHeardBy] = useState<HeardBy | undefined>(); // who turned the last spoken sentence into words
  const [undo, setUndo] = useState<Assistant['undo']>(null);
  const [queue, setQueue] = useState<QueuedItem[]>(loadQueue);
  const [busy, setBusy] = useState(false);
  const [listenWindowUntil, setListenWindowUntil] = useState(0);
  const [focusTick, setFocusTick] = useState(0);
  const [voiceSetup, setVoiceSetup] = useState(false);
  const lastVia = useRef<'mic' | 'text'>('text');
  const lang = useShop().settings.lang;
  const turn = useRef(0); // a newer turn makes the end of an older read-back irrelevant
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const run = useCallback((input0: Input, via: 'mic' | 'text', said?: string) => {
    lastVia.current = via;
    const mine = ++turn.current;
    store.sync();
    const d = store.get();
    // Hindi letters → Hinglish, everywhere: the card, the saved notes and to-dos, the "heard" line
    const names = [...d.customers, ...d.suppliers];
    const input: Input = input0.kind === 'text' && !input0.text.startsWith('#in:') && d.settings.script !== 'devanagari'
      ? { ...input0, text: prepare(input0.text, names, d.settings.lang), alternatives: input0.alternatives?.map((a) => prepare(a, names, d.settings.lang)) }
      : input0;
    const ctx = { ...d, locked: optsRef.current.locked, lockedBalance: d.settings.lockedBalance, preferred: d.settings.lang };
    if (engineRef.current.phase.k === 'idle' && !engineRef.current.work) engineRef.current = { ...engineRef.current, lang: d.settings.lang };
    const startsFlow = engineRef.current.phase.k === 'idle' && !engineRef.current.work;
    const before = engineRef.current;
    let res0 = saathiStep(before, input, ctx);
    // inside the Android app there is no address bar: the mic is allowed in the phone's settings
    if (native && input.kind === 'audio_error' && input.error === 'denied') {
      const en = 'The mic is blocked. Allow it in your phone: Settings → Apps → Zubaani → Permissions → Microphone.';
      const hi = 'Mic band hai. Phone mein allow kariye: Settings → Apps → Zubaani → Permissions → Microphone.';
      res0 = { ...res0, reply: { ...res0.reply, en, text: res0.reply.lang === 'hi' ? hi : res0.reply.lang === 'en' ? en : res0.reply.text, speech: res0.reply.lang === 'hi' ? hi : res0.reply.lang === 'en' ? en : res0.reply.speech } };
    }
    if (said && res0.reply.heard) res0 = { ...res0, reply: { ...res0.reply, heard: said } }; // show the owner's own words, not the app's version of them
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
    if (r.openPage) optsRef.current.onPage?.(r.openPage);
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
      // the microphone never opens by itself: the owner holds the button to answer. On iPhones a mic opened without a press heard nothing, and blocked the next press.
    };
    if (store.get().settings.speak && r.speech) speak(r.speech, r.lang).then(afterSpeech);
    else afterSpeech();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { checkWispr(); }, []);

  // find out early what has been downloaded, so the first tap on the mic has no delay
  useEffect(() => {
    if (!builtInSupported()) return;
    // the Android app: the models are inside it; make them ready on first start, no internet needed
    if (BUNDLED && !native) { downloadEars(lang); return; }
    checkPack(lang);
    if (lang === 'hi' || lang === 'en') { wordsOf('hi').catch(() => undefined); wordsOf('en').catch(() => undefined); }
  }, [lang]);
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

  /** Nothing is being asked: a new sentence may be a new job. */
  const idle = () => engineRef.current.phase.k === 'idle' && !engineRef.current.work && !engineRef.current.intake && !engineRef.current.prefix;
  useEffect(() => setScene(() => { const r = engineRef.current.card ?? replyRef.current; return { shop: store.get(), question: idle() ? undefined : r?.en || 'Yes or no?' }; }), []); // eslint-disable-line react-hooks/exhaustive-deps
  /** What Gemini made of a sentence: the first job now, the others one after another. An answer to a question is taken as it was said. */
  const understood = useCallback((u: Understood, source: Source, via: 'mic' | 'text', asked: boolean) => {
    const [first, ...more] = toSentences(u, new Date(), asked), said = u.transcript.trim();
    setHeardBy(via === 'mic' ? 'cloud' : undefined);
    if (more.length) setQueue((q) => [...q, ...more.map((text) => ({ id: Math.random().toString(36).slice(2), at: Date.now(), text, source, via: via === 'mic' ? via : undefined }))]);
    run({ kind: 'text', text: first ?? said, source, via: via === 'mic' ? 'mic' : 'typed' }, via, said);
  }, [run]);

  const hold = () => {
    const l = store.get().settings.lang, en = 'Hold the button while you speak, then let go.', hi = 'Button dabaye rakhiye, boliye, phir chhodiye.';
    setReply((old) => (old && (old.form || old.tone === 'confirm' || old.tone === 'ask') ? { ...old, hint: l === 'hi' ? hi : en } : { lang: l, tone: 'info', en, text: l === 'hi' ? hi : en }));
  };
  const onMic = useCallback(async (o: MicOutcome) => {
    if (o.kind === 'text' && o.understood) { understood(o.understood, optsRef.current.surface, 'mic', !idle()); return; }
    if (o.kind === 'tapped') { hold(); return; }
    // the form keeps its question on the screen; what went wrong stands under it
    if (o.kind === 'error' && replyRef.current?.form) { const l = store.get().settings.lang, q = replyRef.current; setReply({ ...q, hint: o.error === 'denied' ? 'The mic is blocked. Allow it in the browser settings, or type here.' : l === 'hi' ? 'Sunai nahi diya. Button dabaye rakhiye, boliye, phir chhodiye. Type bhi kar sakte hain.' : 'I did not hear that. Hold the button, speak, then let go. You can also type.' }); return; }
    if (o.kind === 'setup') { setListenWindowUntil(0); setVoiceSetup(true); }
    else if (o.kind === 'none') setListenWindowUntil(0);
    else if (o.kind === 'text') {
      let text = o.text;
      let others = o.alternatives;
      // several guesses, from our own two models or from the browser: believe the one that makes sense in this shop
      const d0 = store.get();
      const here = { ...d0, locked: optsRef.current.locked, lockedBalance: d0.settings.lockedBalance, preferred: d0.settings.lang };
      const now = engineRef.current, yesNo = now.phase.k === 'confirm' || now.phase.k === 'big' || now.work?.at === 'confirm'; // a yes or a no is taken exactly as it was heard
      const guesses = o.heard ? (yesNo ? o.heard : await readAgain(o.heard, [...d0.customers, ...d0.suppliers])).map((g) => tidied(g, here)) : (others.length ? [text, ...others].map((x, i) => ({ text: x, sure: -0.08 * i })) : []);
      if (guesses.length) {
        text = mostSensible(guesses, here, engineRef.current)[0].text;
        if (!o.heard) others = guesses.map((x) => x.text).filter((x) => x !== text);
      }
      const chosen = text;
      // Wispr Flow API (if the server has a key) — better Hinglish + uses the shop's own words
      if (o.blob && wisprAvailable()) {
        const d = store.get();
        const dictionary = [...d.customers.flatMap((c) => [c.name, ...c.aliases]), ...d.products.flatMap((p) => p.aliases), ...d.learned.map((l) => l.word)];
        const w = await wisprTranscribe(o.blob, dictionary, d.settings.lang);
        if (w) text = w;
        setHeardBy(w ? 'cloud' : o.by);
      } else setHeardBy(o.by);
      if (!text) { run({ kind: 'audio_error', error: 'empty' }, 'mic'); return; }
      run({ kind: 'text', text, source: optsRef.current.surface, alternatives: text === chosen ? others : undefined, via: 'mic' }, 'mic');
    } else if (o.kind === 'offline') queueOffline({ blob: o.blob });
    else if (o.kind === 'retry') {
      const l = store.get().settings.lang;
      const [en, hi] = o.why === 'firefox'
        ? ["Firefox can't hear this language yet. I switched to the built-in voice: please say it again.", 'Firefox yeh bhasha abhi nahi samajhta. Apni awaaz wala model laga diya: dobara boliye.']
        : o.why === 'switched'
        ? ['That did not go through. I switched to the other voice service: please say it again.', 'Awaaz nahi pahunchi. Doosri voice service laga di: dobara boliye.']
        : ['The internet dropped. I switched to offline: please say it again.', 'Internet chala gaya. Offline kar diya: dobara boliye.'];
      setReply((old) => (old?.form || old?.tone === 'confirm' || old?.tone === 'ask' ? { ...old, hint: l === 'hi' ? hi : en } : { lang: l, tone: 'info', en, text: l === 'hi' ? hi : en }));
      if (store.get().settings.speak) speak(l === 'hi' ? hi : en, l);
    }
    else {
      run({ kind: 'audio_error', error: o.error }, 'mic');
      if (o.offer) setVoiceSetup(true);
    }
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const { onlineSpeech, voiceEngine } = useShop().settings;
  useEffect(() => { setOnlineSpeech(onlineSpeech !== false, voiceEngine === 'smart'); }, [onlineSpeech, voiceEngine]);
  const mic = useHoldToTalk(onMic, lang);
  useEffect(() => { if (mic.listening) micPressed(); }, [mic.listening]);
  const micRef = useRef(mic);
  micRef.current = mic;

  const say = useCallback((key: string) => {
    const l = store.get().settings.lang;
    turn.current++;
    // a read-back that is waiting for an answer must stay on the screen
    setReply((old) => (old?.form ? { lang: l, tone: old.tone, form: old.form, chips: old.chips, changes: old.changes, text: msg(l, key), en: msg('en', key) } : engineRef.current.phase.k === 'idle' || !old ? { lang: l, tone: 'info', text: msg(l, key), en: msg('en', key) } : { ...old, text: `${msg(l, key)} ${engineRef.current.card?.text ?? old.text}`, en: `${msg('en', key)} ${engineRef.current.card?.en ?? old.en}` }));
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
      if (!item || !navigator.onLine || engineRef.current.phase.k !== 'idle' || engineRef.current.work || engineRef.current.intake) return;
      const rest = queueRef.current.filter((x) => x !== item);
      queueRef.current = rest; // taken: the next tick must not take it again
      setQueue(rest);
      const text = item.text ?? (item.blob ? await wisprTranscribe(item.blob, [], store.get().settings.lang) : null);
      if (text) run({ kind: 'text', text, source: item.source ?? optsRef.current.surface }, item.via ?? 'text');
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

  const send = useCallback(async (text: string, source: Source, alternatives?: string[], via: 'mic' | 'typed' | 'tap' = 'typed') => {
    stopSpeaking();
    micRef.current?.cancel();
    setBusy(true);
    if (via !== 'mic') setHeardBy(undefined);
    // typed or dictated, and nothing is being asked: let Gemini sort it. A tap is already exact.
    if (via === 'typed' && idle() && !text.startsWith('#') && /\s/.test(text.trim()) && geminiReady()) {
      const mine = ++turn.current;
      const u = await askGemini({ text });
      if (mine !== turn.current) { setBusy(false); return; } // something newer happened meanwhile
      if (u) { understood({ ...u, transcript: text }, source, 'text', false); setBusy(false); return; }
    }
    run({ kind: 'text', text, source, alternatives, via }, 'text');
    setBusy(false);
  }, [run, understood]);

  const doUndo = useCallback(() => {
    if (!undo) return;
    store.undoIds(undo.ids, optsRef.current.surface);
    corrected();
    setUndo(null);
    say('undone');
  }, [undo, say]);

  return {
    reply, heardBy, busy, engine, undo, queue, locked: opts.locked, mic, listenWindowUntil, focusTick,
    send, raw: (i) => run(i, 'text'), doUndo,
    dismiss: () => { turn.current++; stopSpeaking(); micRef.current?.cancel(); setReply(null); if (engineRef.current.phase.k !== 'idle' || engineRef.current.work || engineRef.current.intake) { engineRef.current = initialEngine(store.get().settings.lang); setEngine(engineRef.current); } setListenWindowUntil(0); },
    queueOffline, voiceSetup, closeVoiceSetup: () => setVoiceSetup(false),
  };
}
