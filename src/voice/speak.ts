// Read-backs aloud. In the Android app: the phone's own voices. On the web: the natural
// voice (Hindi and English) if it has been downloaded, otherwise a good voice that is
// already on the device. Robotic voices are never used: a soft chime plays instead, and
// the card shows the same words.
import { Lang, langInfo } from '../core/lang/langs';
import { naturalVoice, synthesise, VOICE_RATE, warmVoice } from './builtin';
import { native } from './native';
import { chooseVoice } from './voices';

let voices: SpeechSynthesisVoice[] = [];
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;

function loadVoices() { voices = synth?.getVoices() ?? []; }
if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }

const within = (ms: number, p: Promise<unknown>) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]).then(() => undefined); // never hang the flow

let ctx: AudioContext | null = null;
const audio = () => (ctx ??= new AudioContext());
let playing: AudioBufferSourceNode | null = null;
let turn = 0; // goes up on every new sentence and on stop: older ones then stay silent
const made = new Map<string, Float32Array>(); // the latest sentences, ready to repeat

async function sayNaturally(text: string, lang: 'hi' | 'en', mine: number): Promise<void> {
  const key = `${lang}:${text}`;
  const pcm = made.get(key) ?? (await synthesise(text, lang));
  made.delete(key);
  made.set(key, pcm);
  if (made.size > 20) made.delete(made.keys().next().value!);
  if (mine !== turn || !pcm.length) return;
  const a = audio();
  if (a.state === 'suspended') await a.resume();
  if (mine !== turn) return;
  const buf = a.createBuffer(1, pcm.length, VOICE_RATE);
  buf.getChannelData(0).set(pcm);
  const src = a.createBufferSource();
  src.buffer = buf;
  src.connect(a.destination);
  playing = src;
  await new Promise<void>((done) => { src.onended = () => done(); src.start(); });
}

export async function speak(text: string, lang: Lang): Promise<void> {
  if (!text) return;
  const clean = text.replace(/ — /g, ', ');
  stopSpeaking();
  const mine = turn;
  if (native) {
    await within(15000, native.speak({ text: clean, lang: langInfo(lang).bcp47 }).catch(() => undefined));
    return;
  }
  if (naturalVoice(lang)) {
    const ok = await within(30000, sayNaturally(clean, lang, mine)).then(() => true, () => false);
    if (ok || mine !== turn) return;
  }
  const phone = /Android|iPhone|iPad/.test(navigator.userAgent);
  const v = chooseVoice(voices, lang);
  // phones sometimes list no voices although they have good ones
  if (!synth || (!v && !(phone && !voices.length))) { await chime(); return; }
  await within(15000, new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(clean);
    if (v) u.voice = v;
    u.lang = v?.lang ?? langInfo(lang).bcp47;
    u.rate = 0.95;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    synth.speak(u);
  }));
}

export function stopSpeaking() {
  turn++;
  try { playing?.stop(); } catch { /* already over */ }
  playing = null;
  if (native) native.stopSpeaking().catch(() => undefined);
  else synth?.cancel();
}

/** Load the natural voice before the first read-back needs it. */
export const warmSpeech = () => warmVoice();

/** Two soft notes: "look at the card". */
async function chime() {
  try {
    const a = audio();
    if (a.state === 'suspended') await within(300, a.resume());
    [[660, 0], [880, 0.16]].forEach(([freq, at]) => {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + at;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch { /* no sound here */ }
  await new Promise((r) => setTimeout(r, 600));
}

/** Short beep: the microphone is open. */
export function beep(freq = 880, ms = 90) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = freq; g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination); o.start();
    setTimeout(() => { o.stop(); ctx.close(); }, ms);
  } catch { /* ignore */ }
}
