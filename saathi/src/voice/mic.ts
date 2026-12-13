// The microphone button. Tap it, speak, and it stops by itself (or hold it while speaking).
// What turns speech into text, in this order:
//   Google's recogniser while online (Chrome, Edge, Safari and the Android app) → Gemini,
//   if it has a key → the built-in model (once downloaded; works offline, and the sound
//   never leaves the device) → our server's Wispr key. With "Smart" chosen in Settings,
//   Gemini comes first. With none of these, the app offers to download the built-in model.
import type { Heard } from './features';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Lang, langInfo } from '../core/lang/langs';
import { builtInSupported, checkPack, downloadEars, packState, partner, transcribe, warmUp } from './builtin';
import { SAMPLE_RATE } from './features';
import { HOLD_MAX_MS, joinPieces, MAX_MS, Mode, shouldStop, SpeechWatch, watchSpeech, whoHears } from './listen';
import { native, NativeResult } from './native';
import { askGemini, geminiReady } from './gemini';
import type { Understood } from '../core/understand';
import { wisprAvailable } from './wispr';

/** Who turned the sound into words. 'browser' and 'cloud' send the sound off the phone. */
export type HeardBy = 'device' | 'phone' | 'browser' | 'cloud';
export type MicError = 'short' | 'quiet' | 'clipping' | 'noisy' | 'empty' | 'unsupported' | 'denied' | 'nomic' | 'hearFailed';
export type MicOutcome =
  | { kind: 'text'; text: string; alternatives: string[]; heard?: Heard[]; blob?: Blob; by?: HeardBy; understood?: Understood } // `heard`: what each of the app's own models wrote
  | { kind: 'error'; error: MicError; offer?: boolean } // offer: the built-in voice may do better
  | { kind: 'offline'; blob?: Blob }
  | { kind: 'retry'; why?: 'internet' | 'firefox' | 'switched' } // the online recogniser dropped ('switched': another online one takes over; or Firefox's has no model for this language): the built-in voice from now, say it again
  | { kind: 'setup' } // nothing here can hear yet: offer the built-in voice
  | { kind: 'tapped' } // a short tap: say that the button has to be held
  | { kind: 'none' }; // nobody answered the "yes or no?" window: say nothing

type SR = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; processLocally?: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onaudiostart: (() => void) | null;
};

const SRClass = (): (new () => SR) | undefined =>
  (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;

export const speechSupported = () => !!native || (typeof window !== 'undefined' && (builtInSupported() || !!SRClass() || wisprAvailable()));

/** Phones and tablets, also when Chrome asks for the "desktop site". */
const onPhone = () => /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.matchMedia('(pointer: coarse)').matches);
// The browser's recogniser always has the microphone to itself. If the page opens it too
// (for a level meter), Android gives the recogniser silence.
const ANSWER_MS = 8000; // the recogniser takes a moment to start, and stops by itself
let lastEnd: Promise<void> = Promise.resolve(); // when the previous recogniser has let go of the microphone

const AFTER_RELEASE = 300; // people let go while still saying the last word
export const HOLD_MS = 350; // a shorter press is a tap
const QUIET_DBFS = -45;

interface Session {
  mode: Mode; windowMs: number; t0: number; opening: boolean; closed: boolean; timer?: number;
  own: boolean; gemini?: boolean; lang: Lang; watch: SpeechWatch;
  local?: boolean;         // Firefox's recogniser, which runs on the computer
  alone: boolean;          // the browser's recogniser has the microphone to itself
  letGo?: boolean;         // the held button has been released
  onTap?: () => void;      // it turned out to be a tap, not a hold
  over?: boolean;          // the recogniser has ended
  rec?: SR; stream?: MediaStream; recorder?: MediaRecorder; chunks: Blob[];
  finals: string[]; live: string; lives?: string[]; alts: string[]; avgDb?: number; unlisten?: () => void;
  error?: string; micError?: MicError; ended?: () => void; nativeResult?: NativeResult;
}

const canOffer = (lang: Lang) => builtInSupported() && packState(lang).status !== 'ready';

const micErrorOf = (e: unknown): MicError => {
  const name = (e as Error)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  return navigator.mediaDevices ? 'nomic' : 'unsupported'; // no mediaDevices: the page is not on https
};

/**
 * The recording so far → 16 kHz mono sound, as the models expect. MediaRecorder takes it
 * straight from the microphone. Live Web Audio must not be used for this: in Chrome it
 * lost up to half of a sentence, and the model then heard nothing.
 */
async function toPcm(chunks: Blob[]): Promise<Float32Array> {
  if (!chunks.length) return new Float32Array(0);
  const bytes = await new Blob(chunks, { type: chunks[0].type }).arrayBuffer();
  const buf = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(bytes);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) buf.getChannelData(c).forEach((v, k) => { out[k] += v / buf.numberOfChannels; });
  return out;
}

/**
 * Firefox hands over a recording by size, not by time: in a quiet room nothing arrives until
 * the end. So there, "it is running" comes from the recorder's start event, and the level
 * and the pause from listening along. The text still comes from the recording itself.
 */
// Online first: Google's recogniser while online (better with noisy Hinglish): Android's in the
// app, the browser's in Chrome and Edge. Offline, the models inside the app or downloaded to
// the browser. A dropped connection switches to offline for a few minutes. Brave claims a
// recogniser but it never works, and Firefox has none: they stay offline.
let preferOnline = true;
let onlineDownUntil = 0;
let smartFirst = false;
export const setOnlineSpeech = (on: boolean, smart = false) => { preferOnline = on; smartFirst = smart; };
/** Online speech turned off in Settings: the sound goes to nobody, Gemini included. */
const mayAskGemini = () => geminiReady() && (preferOnline || browserSpeech() !== 'online');
const isBrave = () => typeof navigator !== 'undefined' && 'brave' in navigator;
const isFirefox = () => typeof navigator !== 'undefined' && /\b(?:firefox|fxios)\//i.test(navigator.userAgent);
/** The browser's own recogniser: Chrome, Edge and Safari send speech online; Firefox's runs on the computer. Brave's does not work. */
export const browserSpeech = (): 'online' | 'local' | null =>
  native ? 'online' : typeof window === 'undefined' || !SRClass() || isBrave() ? null : isFirefox() ? 'local' : 'online';
export const onlineSpeechAvailable = () => browserSpeech() !== null;

// Firefox has a model for some languages only, and may have to download it first.
type Avail = 'available' | 'downloadable' | 'downloading' | 'unavailable';
type LocalOpts = { langs: string[]; processLocally: boolean };
const localAvail = new Map<string, Avail>();
async function checkLocal(bcp47: string, tapped: boolean): Promise<Avail> {
  const known = localAvail.get(bcp47);
  if (known === 'available' || known === 'unavailable') return known;
  const C = SRClass() as unknown as { available?: (o: LocalOpts) => Promise<Avail>; install?: (o: LocalOpts) => Promise<boolean> } | undefined;
  const opts = { langs: [bcp47], processLocally: true };
  let a: Avail;
  // without available() there is no asking: try it, and an error will say no
  try { a = C?.available ? await C.available(opts) : 'available'; } catch { a = 'unavailable'; }
  if (a === 'downloadable' && tapped && C?.install && navigator.onLine) {
    // install() needs the tap that started listening, and one call uses it up: one language at a time
    a = 'downloading'; // ready for a later sentence; this one uses the built-in voice
    C.install(opts).then((ok) => localAvail.set(bcp47, ok ? 'available' : 'unavailable'), () => localAvail.delete(bcp47)); // refused: ask again on a later tap
  }
  if (a !== 'downloadable') localAvail.set(bcp47, a);
  return a;
}
const useBrowser = (bcp47: string) => {
  const k = browserSpeech();
  if (!preferOnline || !k) return false;
  return k === 'local' ? localAvail.get(bcp47) === 'available' : navigator.onLine && Date.now() > onlineDownUntil;
};
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Safari\//.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent)); // their recording cannot be read until it is complete
const piecesAreLate = () => /Firefox\//.test(navigator.userAgent) || isApple() || !!native;
// (The Android app too: decoding the whole recording again every quarter second is slow in its
// web view, so the end of a sentence was noticed a second late. The live level is enough there.)

function listenAlong(s: Session, onLevel: (db: number, ms: number) => void) {
  const ctx = new AudioContext();
  const an = ctx.createAnalyser();
  an.fftSize = 2048;
  ctx.createMediaStreamSource(s.stream!).connect(an);
  ctx.resume().catch(() => undefined);
  const buf = new Float32Array(an.fftSize), t0 = performance.now();
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const db = 20 * Math.log10(Math.sqrt(sum / buf.length) || 1e-5), now = performance.now();
    s.watch.hear(db, now);
    onLevel(db, now - t0);
  }, 40);
  s.unlisten = () => { clearInterval(timer); ctx.close().catch(() => undefined); };
}

/** Ask for the last piece of the recording, and wait until it is there. */
function finishRecording(s: Session): Promise<void> {
  const r = s.recorder;
  if (!r || r.state === 'inactive') return Promise.resolve();
  return new Promise((done) => {
    r.addEventListener('stop', () => done(), { once: true });
    setTimeout(done, 2000);
    r.stop();
  });
}

/** The same sound at a normal loudness; null when there is nothing but silence. */
function louder(pcm: Float32Array): Float32Array | null {
  let peak = 0; for (const v of pcm) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.002) return null;
  const gain = Math.min(25, 0.8 / peak);
  return gain <= 1.2 ? pcm : pcm.map((v) => v * gain);
}

const STEP = SAMPLE_RATE / 50; // 20 ms
/** Loudness and speech, measured on the recording itself. Returns the latest loudness. */
function measure(s: Session, pcm: Float32Array): number {
  s.watch = watchSpeech();
  let total = 0, n = 0, recent = -100;
  for (let at = 0; at + STEP <= pcm.length; at += STEP) {
    let sum = 0;
    for (let k = at; k < at + STEP; k++) sum += pcm[k] * pcm[k];
    const db = 20 * Math.log10(Math.sqrt(sum / STEP) || 1e-5);
    s.watch.hear(db, ((at + STEP) / SAMPLE_RATE) * 1000);
    total += db; n++;
    if (at + STEP * 8 > pcm.length) recent = Math.max(recent, db);
  }
  s.avgDb = n ? total / n : undefined;
  return recent;
}

export function useHoldToTalk(onOutcome: (o: MicOutcome) => void, lang: Lang) {
  const [listening, setListening] = useState(false);
  const [opening, setOpening] = useState(false); // tapped, but the microphone is not running yet
  const [thinking, setThinking] = useState(false);
  const [level, setLevel] = useState(0);
  const [metered, setMetered] = useState(false); // is the loudness known?
  const [interim, setInterim] = useState('');
  const cur = useRef<Session | null>(null);
  const stopping = useRef<Session | null>(null);
  const epoch = useRef(0); // goes up whenever a recording still being worked on must be dropped
  const cb = useRef(onOutcome);
  cb.current = onOutcome;
  const langRef = useRef(lang);
  langRef.current = lang;

  /** Release the microphone. Safe to call at any time, even while it is still opening. */
  const release = useCallback((s: Session) => {
    s.closed = true;
    s.unlisten?.();
    s.unlisten = undefined;
    if (s.timer) clearTimeout(s.timer);
    if (s.recorder?.state === 'recording') s.recorder.stop();
    s.stream?.getTracks().forEach((t) => t.stop());
    if (cur.current === s || !cur.current) { setLevel(0); setListening(false); setOpening(false); }
  }, []);

  const stop = useCallback(async () => {
    const s = cur.current;
    if (!s || s.closed) return;
    // let go before the microphone was running: it must not start recording after that
    if (s.opening) {
      if (s.mode !== 'hold') return;
      cur.current = null;
      release(s);
      cb.current({ kind: 'error', error: 'short' });
      return;
    }
    cur.current = null;
    stopping.current = s; // still waiting for its result
    const mine = epoch.current;
    const tell = (o: MicOutcome) => { if (mine === epoch.current) cb.current(o); };
    const auto = s.mode === 'answer';
    if (s.timer) clearTimeout(s.timer);

    if (s.own) {
      setThinking(true);
      setListening(false);
      await finishRecording(s);
      release(s);
      try {
        const pcm = await toPcm(s.chunks);
        measure(s, pcm); // including the end, which the last check had not seen
        if (mine !== epoch.current) return;
        // a quiet voice on a phone is still a voice: it is made louder, and Gemini decides whether there are words in it
        const loud = louder(pcm);
        if (s.gemini && loud && (s.watch.heard() || (!auto && pcm.length > SAMPLE_RATE * 0.4))) {
          const u = await askGemini({ pcm: loud });
          if (mine !== epoch.current) return;
          if (u?.transcript.trim()) { tell({ kind: 'text', text: u.transcript.trim(), alternatives: [], by: 'cloud', understood: u }); return; }
          if (u) { tell(auto ? { kind: 'none' } : { kind: 'error', error: 'empty' }); return; }
        }
        // Gemini did not answer, and there is no model here: the next tap uses the browser's own
        if (s.gemini && packState(s.lang).status !== 'ready') { tell(auto ? { kind: 'none' } : s.watch.heard() ? { kind: 'retry', why: 'switched' } : { kind: 'error', error: 'quiet' }); return; }
        const heard = auto && !s.watch.heard() ? [] : await transcribe(pcm, s.lang);
        if (heard.length) tell({ kind: 'text', text: heard[0].text, alternatives: [], heard, by: 'device' });
        else if (auto) tell({ kind: 'none' });
        else tell({ kind: 'error', error: s.avgDb !== undefined && s.avgDb < QUIET_DBFS && !s.watch.heard() ? 'quiet' : 'empty' });
      } catch {
        // the browser may have deleted the download
        if (packState(s.lang).status === 'none') tell({ kind: 'setup' });
        else tell({ kind: 'error', error: 'hearFailed' });
      } finally { if (mine === epoch.current) setThinking(false); }
      return;
    }

    if (s.alone) { release(s); setThinking(true); } // it may still be working out the words
    await new Promise<void>((res) => {
      s.ended = res;
      if (s.nativeResult || s.error || s.over) return res();
      if (native) native.stopListening().catch(() => res());
      else if (s.rec) { try { s.rec.stop(); } catch { res(); } } else res();
      setTimeout(res, s.alone ? 8000 : native ? 5000 : 2500);
    });
    await finishRecording(s);
    release(s);
    if (s.alone && mine === epoch.current) setThinking(false);

    if (native) {
      const r = s.nativeResult ?? { alternatives: [], error: 'empty' as const };
      const [text = '', ...alternatives] = r.alternatives;
      if (text) tell({ kind: 'text', text, alternatives, by: 'phone' });
      else if (auto || r.error === 'cancelled') tell({ kind: 'none' });
      else if (r.error === 'network' && mayAskGemini()) { onlineDownUntil = Date.now() + 180000; tell({ kind: 'retry', why: 'switched' }); }
      else if (r.error === 'network' && builtInSupported()) { onlineDownUntil = Date.now() + 180000; tell({ kind: 'retry' }); }
      else if (r.error === 'network') tell({ kind: 'offline' });
      else tell({ kind: 'error', error: r.error === 'unsupported' ? 'unsupported' : 'empty' });
      return;
    }
    const text = (s.alone ? joinPieces([...s.finals, s.live]) : s.finals.join(' ') || s.live).trim();
    const blob = s.chunks.length ? new Blob(s.chunks, { type: s.chunks[0].type }) : undefined;
    // the browser has no working recogniser (some only pretend to)
    // Firefox has no model for this language after all: the built-in voice from now on
    if (!text && s.local && s.alone && (s.error === 'language-not-supported' || s.error === 'service-not-allowed' || s.error === 'network')) {
      localAvail.set(langInfo(s.lang).bcp47, 'unavailable');
      if (packState(s.lang).status === 'ready') { tell({ kind: 'retry', why: 'firefox' }); return; }
    }
    const broken = s.error === 'service-not-allowed' || s.error === 'language-not-supported' || (s.error === 'network' && navigator.onLine);
    // the recogniser may swap a name at the last moment ("Soma" became "time"): what it showed before is a guess too, if it is as long
    const long = text.split(/\s+/).length, shown = (s.lives ?? []).filter((x) => x !== text && x.split(/\s+/).length === long && !s.alts.includes(x)).reverse().slice(0, 2);
    if (text) tell({ kind: 'text', text, alternatives: [...shown, ...s.alts], blob, by: 'browser' });
    else if (auto && !text) tell({ kind: 'none' });
    // Google's recogniser failed: Gemini hears the next few minutes
    else if (!s.local && (broken || s.error === 'network') && mayAskGemini()) { onlineDownUntil = Date.now() + 180000; tell({ kind: 'retry', why: 'switched' }); }
    else if (s.error === 'network' && !s.local && packState(s.lang).status === 'ready') { onlineDownUntil = Date.now() + 180000; tell({ kind: 'retry' }); }
    else if (s.micError) tell({ kind: 'error', error: s.micError });
    else if (broken && canOffer(s.lang)) tell({ kind: 'setup' });
    else if (s.error === 'not-allowed') tell({ kind: 'error', error: 'denied' });
    else if (s.error === 'service-not-allowed' || s.error === 'language-not-supported') tell({ kind: 'error', error: 'unsupported' });
    else if (!navigator.onLine || s.error === 'network') tell({ kind: 'offline', blob });
    else if (s.avgDb !== undefined && s.avgDb < QUIET_DBFS && !s.watch.heard()) tell({ kind: 'error', error: 'quiet' });
    else if (blob && wisprAvailable()) tell({ kind: 'text', text: '', alternatives: [], blob });
    // the browser's recogniser heard nothing although the button was held (iPhones do this): somebody else listens next time
    else if (s.alone && !s.local && mayAskGemini()) { onlineDownUntil = Date.now() + 600000; tell({ kind: 'retry', why: 'switched' }); }
    else if (s.alone && !s.local && packState(s.lang).status === 'ready') { onlineDownUntil = Date.now() + 600000; tell({ kind: 'retry' }); }
    else tell({ kind: 'error', error: 'empty', offer: s.alone && !onPhone() && canOffer(s.lang) });
  }, [release]);

  const start = useCallback(async (opts: { answerMs?: number } = {}) => {
    const auto = opts.answerMs !== undefined;
    if (cur.current) {
      if (auto) return;
      // pressing the button takes over from the automatic "yes or no?" window
      const old = cur.current;
      cur.current = null;
      old.rec?.abort();
      if (native) await native.cancelListening().catch(() => undefined);
      release(old);
    }
    epoch.current++;
    setThinking(false);
    const s: Session = {
      mode: auto ? 'answer' : 'hold', windowMs: opts.answerMs ?? 0, t0: performance.now(), opening: false, closed: false,
      own: false, alone: false, lang: langRef.current, watch: watchSpeech(),
      finals: [], live: '', alts: [], chunks: [],
    };
    cur.current = s;
    setOpening(true);
    setListening(false);
    setInterim('');
    setMetered(!!native);
    const gaveUp = () => s.closed || cur.current !== s;
    const fail = (o: MicOutcome) => {
      if (gaveUp()) { release(s); return; }
      cur.current = null;
      release(s);
      cb.current(auto ? { kind: 'none' } : o);
    };

    // before anything waits: Firefox's install() only works straight from the tap
    const localCheck = browserSpeech() === 'local' ? checkLocal(langInfo(s.lang).bcp47, !auto) : null;
    if (builtInSupported()) {
      s.opening = true;
      await checkPack(s.lang);
      if (gaveUp()) return;
      s.own = packState(s.lang).status === 'ready';
    }
    const bcp = langInfo(s.lang).bcp47;
    s.local = browserSpeech() === 'local';
    if (localCheck) { await localCheck; if (gaveUp()) return; }
    if (s.own && useBrowser(bcp)) s.own = false;
    s.gemini = whoHears({ smart: smartFirst, browser: !s.local && useBrowser(bcp), gemini: mayAskGemini() }) === 'gemini';
    if (s.gemini) s.own = true; // the app records by itself, and Gemini hears the recording
    // Firefox's recogniser only in a language it has a model for; otherwise the built-in voice (or setting it up)
    const noLocal = s.local && localAvail.get(bcp) !== 'available';
    // a recording for Wispr needs the microphone too, so it is one or the other
    const Rec = native || s.own || wisprAvailable() || noLocal ? undefined : SRClass();
    s.alone = !!Rec;
    if (!native && !s.own && !Rec && !wisprAvailable()) {
      fail(builtInSupported() ? { kind: 'setup' } : { kind: 'error', error: 'unsupported' });
      return;
    }
    const ready = () => { s.opening = false; setOpening(false); setListening(true); };
    if (s.alone) {
      // two at once: the new one would be refused, or hear nothing
      s.opening = true;
      await Promise.race([lastEnd, new Promise((r) => setTimeout(r, 1500))]);
      if (gaveUp()) return;
    }
    // Somebody who already has one of Hindi and English gets the other (on a laptop, where
    // data is not scarce; phones have a button for it in Settings).
    const other = partner(s.lang);
    if (s.own && !s.gemini && other && !onPhone() && navigator.onLine) checkPack(other).then(() => { const o = packState(other); if (o.status === 'none' && !o.error) downloadEars(s.lang); });
    if (s.own) { if (packState(s.lang).status === 'ready') warmUp(s.lang); } else if (s.alone) s.opening = false; else if (native) ready(); else s.opening = true;
    navigator.vibrate?.(30);
    // the level meter normally ends a recording; this is for when it cannot run
    const limit = () => { s.timer = window.setTimeout(() => { if (cur.current === s && s.mode !== 'hold') stop(); }, s.mode === 'answer' && s.alone ? ANSWER_MS : s.mode === 'answer' && !s.own ? s.windowMs : MAX_MS); };
    window.setTimeout(() => { if (cur.current === s) stop(); }, HOLD_MAX_MS);
    if (!s.own) limit(); // the built-in model's time starts with its first sound

    if (native && !s.own) {
      const r = await native.listen({ lang: langInfo(langRef.current).bcp47 }).catch(() => ({ started: false, reason: 'unsupported' as const }));
      if (r.started) { if (s.closed) native.cancelListening().catch(() => undefined); return; }
      if (cur.current === s) cur.current = null;
      const wasOpen = !s.closed;
      release(s);
      // after the permission question, the shopkeeper simply taps the button again
      if (wasOpen) cb.current({ kind: 'error', error: r.reason === 'permission' ? 'short' : 'unsupported' });
      return;
    }

    if (Rec) {
      let letGoOfMic = () => {};
      lastEnd = new Promise((r) => { letGoOfMic = r; });
      const before: string[] = []; // a held button: what earlier rounds heard
      let idle: number | undefined, rounds = 0;
      // A tap ends after a pause. Laptops listen continuously (so that a held button misses
      // nothing), which means the recogniser will not end it.
      const pauseSoon = () => { clearTimeout(idle); if (!onPhone()) idle = window.setTimeout(() => { if (cur.current === s && s.mode !== 'hold') stop(); }, 1600); };
      s.onTap = () => { if (s.finals.length || s.live) pauseSoon(); };
      const round = () => {
        const rec = new Rec();
        const startedAt = performance.now();
        rounds++;
        rec.lang = langInfo(langRef.current).bcp47;
        if (s.local) rec.processLocally = true;
        rec.interimResults = true;
        rec.continuous = !onPhone() || isApple(); // an iPhone would stop at the first pause while the button is held. Android's recogniser always stops at a pause
        rec.maxAlternatives = 3;
        rec.onresult = (e) => {
          const finals: string[] = [], alts: string[] = [];
          let live = '';
          for (let i = 0; i < e.results.length; i++) {
            const res = e.results[i];
            if (res.isFinal) {
              finals.push(res[0].transcript);
              for (let a = 1; a < res.length; a++) alts.push(res[a].transcript);
            } else live += res[0].transcript;
          }
          s.finals = [...before, ...(onPhone() ? [joinPieces(finals)] : finals).filter(Boolean)];
          s.live = live;
          const whole = joinPieces([...s.finals, live]); if (whole && s.lives?.[s.lives.length - 1] !== whole) s.lives = [...(s.lives ?? []), whole].slice(-6);
          s.alts = s.finals.length === 1 ? alts : []; // alternatives of one piece are not whole sentences
          if (!s.closed) setInterim(joinPieces([...s.finals, live]));
          pauseSoon();
        };
        rec.onerror = (e) => {
          if (e.error === 'aborted' || e.error === 'no-speech') return;
          s.error = e.error;
          if (cur.current === s) stop(); // it will never hear anything: say so now
        };
        // "Listening" only once it really has the microphone, or the first word is lost
        const open = () => { if (!gaveUp()) ready(); };
        rec.onaudiostart = open;
        setTimeout(open, 1000); // not every browser says so
        rec.onend = () => {
          // still held: a pause is not the end. (A recogniser that keeps failing at once is not restarted for ever.)
          if (cur.current === s && s.mode === 'hold' && !s.letGo && !s.error && (performance.now() - startedAt > 400 || rounds < 5)) {
            const heard = joinPieces([...s.finals.slice(before.length), s.live]);
            if (heard) before.push(heard);
            s.finals = [...before];
            s.live = '';
            round();
            return;
          }
          clearTimeout(idle);
          s.over = true;
          letGoOfMic();
          s.ended?.();
          if (cur.current === s) stop(); // it decided the sentence was over
        };
        s.rec = rec;
        try { rec.start(); } catch { s.over = true; letGoOfMic(); stop(); }
      };
      round();
      if (s.alone) return; // nothing else may open the microphone
    }

    // Record. The level, the pause that ends it, and the text all come from this one recording.
    try {
      if (!navigator.mediaDevices) throw new Error('not https');
      // no filters or automatic volume: they can remove or distort speech
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: false, echoCancellation: false, autoGainControl: false } });
      if (gaveUp()) { stream.getTracks().forEach((t) => t.stop()); return; }
      s.stream = stream;
      const r = new MediaRecorder(stream, { audioBitsPerSecond: 128000 });
      s.recorder = r;
      const along = piecesAreLate();
      let checking = false;
      const check = async () => {
        if (along || checking || gaveUp()) return;
        checking = true;
        try {
          const pcm = await toPcm(s.chunks);
          if (gaveUp()) return;
          setMetered(true);
          setLevel(Math.max(0, Math.min(1, (measure(s, pcm) + 60) / 50)));
          if (shouldStop(s.mode, s.watch, (pcm.length / SAMPLE_RATE) * 1000, 0, s.windowMs)) stop();
        } catch { /* not decodable until it is complete (some browsers): tap again to stop, or the time limit does */ }
        finally { checking = false; }
      };
      // Starting the microphone can take a second. Only the first sound proves that it
      // runs: saying "listening" earlier would cut off the first word, often the name.
      await new Promise<void>((started, failed) => {
        const give = setTimeout(() => failed(new Error('no sound')), 6000);
        r.onerror = () => { clearTimeout(give); failed(new Error('recorder')); };
        r.ondataavailable = (e) => {
          if (!e.data.size) return;
          s.chunks.push(e.data);
          clearTimeout(give);
          started();
          check();
        };
        if (along) r.onstart = () => { clearTimeout(give); started(); };
        r.start(250);
      });
      if (gaveUp()) { release(s); return; }
      ready();
      s.t0 = performance.now();
      if (along) {
        setMetered(true);
        listenAlong(s, (db, ms) => {
          if (gaveUp()) return;
          setLevel(Math.max(0, Math.min(1, (db + 60) / 50)));
          if (shouldStop(s.mode, s.watch, ms, 0, s.windowMs)) stop();
        });
      }
      if (s.own) limit();
    } catch (e) {
      fail({ kind: 'error', error: micErrorOf(e) });
    }
  }, [release, stop]);

  /** The button went up: after a hold that ends it, after a tap it goes on until a pause. */
  const letGo = useCallback((heldMs: number) => {
    const s = cur.current;
    if (!s || s.mode !== 'hold') return;
    if (heldMs >= HOLD_MS) {
      if (s.opening) stop();
      else { s.letGo = true; window.setTimeout(() => { if (cur.current === s) stop(); }, AFTER_RELEASE); }
      return;
    }
    // a tap is not enough: the button is held while speaking (a press from the keyboard is a tap that goes on)
    if (heldMs > 0) { cur.current = null; epoch.current++; s.rec?.abort(); native?.cancelListening().catch(() => undefined); release(s); cb.current({ kind: 'tapped' }); return; }
    s.mode = 'tap';
    s.onTap?.();
  }, [stop, release]);

  /** Stop listening, and drop a recording that is still being turned into text. */
  const cancel = useCallback(() => {
    epoch.current++;
    setThinking(false);
    const s = cur.current;
    if (!s) return;
    cur.current = null;
    s.rec?.abort();
    native?.cancelListening().catch(() => undefined);
    release(s);
  }, [release]);

  /** After a read-back: reopen the mic for a few seconds for "haan / nahi". */
  const listenFor = useCallback((ms: number) => { start({ answerMs: ms }); }, [start]);
  /** Is the button itself in use (not just the "yes or no?" window)? */
  const active = useCallback(() => !!cur.current && cur.current.mode !== 'answer', []);

  useEffect(() => {
    if (!native) return;
    const subs = [
      native.addListener('partial', (d) => { if (cur.current) setInterim(d.text); }),
      native.addListener('level', (d) => { if (cur.current) setLevel(d.value); }),
      native.addListener('result', (d) => {
        const s = cur.current;
        if (s) { s.nativeResult = d; stop(); return; } // the phone decided the sentence was over
        if (stopping.current) { stopping.current.nativeResult = d; stopping.current.ended?.(); }
      }),
    ];
    return () => { subs.forEach((p) => p.then((h) => h.remove())); };
  }, [stop]);

  useEffect(() => cancel, [cancel]);
  return { listening, opening, thinking, level, metered, interim, start, stop, letGo, active, listenFor, cancel };
}
