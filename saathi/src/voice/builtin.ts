// The built-in speech models, as the rest of the app uses them: what is downloaded,
// and "turn this sound into text" / "read this text aloud". It all happens on this device.
import { useSyncExternalStore } from 'react';
import { Lang } from '../core/lang/langs';
import type { Job } from './model.worker';
import { BUNDLED, CorruptDownload, downloadPack, PackId, packReady, packSize, removePack, storageAvailable } from './modelStore';
import { native } from './native';
import { latticeOf, reread } from './beam';
import { afterRunUp, certainty, decode, Heard, melFeatures, parseVocab, SAMPLE_RATE, trimSilence, withRunUp } from './features';

export interface PackState { status: 'checking' | 'none' | 'downloading' | 'ready'; percent: number; error?: 'space' | 'failed' }
const NONE: PackState = { status: 'none', percent: 0 };
const CHECKING: PackState = { status: 'checking', percent: 0 };
const READY: PackState = { status: 'ready', percent: 100 };

// In the Android app too: the model is inside the app, so voice works offline from the start.
export const builtInSupported = () => insideApp('hi') || storageAvailable();
/** The Saathi Android app carries Hindi and English and runs them natively: nothing to download. */
const insideApp = (id: PackId) => !!native && BUNDLED && (id === 'hi' || id === 'en');

let packs: ReadonlyMap<PackId, PackState> = new Map();
const watchers = new Set<() => void>();
function set(id: PackId, s: PackState) { packs = new Map(packs).set(id, s); watchers.forEach((f) => f()); }
export const packState = (id: PackId): PackState => packs.get(id) ?? CHECKING;

const checks = new Map<PackId, Promise<void>>();
/** Find out (once) whether a pack is already on this device. */
export function checkPack(id: PackId): Promise<void> {
  if (insideApp(id)) { if (packState(id).status !== 'ready') set(id, READY); return Promise.resolve(); }
  if (!builtInSupported()) return Promise.resolve();
  let c = checks.get(id);
  if (!c) {
    c = packReady(id).catch(() => false).then((ok) => { if (packState(id).status === 'checking') set(id, ok ? READY : NONE); });
    checks.set(id, c);
  }
  return c;
}

export function usePack(id: PackId): PackState {
  return useSyncExternalStore((f) => { watchers.add(f); checkPack(id); return () => watchers.delete(f); }, () => packState(id));
}

/** People mix Hindi and English, whichever one is chosen in Settings. Each model only knows its own language. */
export const partner = (lang: Lang): Lang | null => (lang === 'hi' ? 'en' : lang === 'en' ? 'hi' : null);
/** Everything that is needed to understand this language well. */
export const earsFor = (lang: Lang): Lang[] => [lang, partner(lang)].filter((x): x is Lang => !!x);
export async function downloadEars(lang: Lang) {
  for (const l of earsFor(lang)) {
    await checkPack(l);
    if (packState(l).status !== 'ready') await download(l);
    if (packState(l).status !== 'ready') return; // stopped or failed: the card says so
  }
}

const running = new Map<PackId, AbortController>();
export async function download(id: PackId): Promise<void> {
  if (running.has(id) || packState(id).status === 'ready') return;
  const stop = new AbortController();
  running.set(id, stop);
  const total = packSize(id);
  let shown = 0;
  set(id, { status: 'downloading', percent: 0 });
  try {
    await downloadPack(id, stop.signal, (bytes) => {
      const percent = Math.min(99, Math.floor((bytes / total) * 100));
      if (percent !== shown && !stop.signal.aborted) { shown = percent; set(id, { status: 'downloading', percent }); }
    });
    set(id, READY);
  } catch (e) {
    const error = (e as Error).name === 'QuotaExceededError' ? 'space' : 'failed';
    if (e instanceof CorruptDownload) console.warn('The downloaded speech file was damaged, so it was deleted.');
    set(id, stop.signal.aborted ? NONE : { ...NONE, error });
  } finally { running.delete(id); }
}
/** Stops the download. What has arrived is kept, so it can carry on later. */
export const cancelDownload = (id: PackId) => running.get(id)?.abort();

export async function removeDownload(id: PackId) {
  if (id === 'voice') mouth.close(); else ears.close();
  await removePack(id);
  set(id, NONE);
}

/** One worker, its waiting jobs, and what it has loaded. */
class Helper {
  private worker: Worker | null = null;
  private waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();
  private next = 1;
  private loaded: { key: string; done: Promise<unknown> } | null = null;

  private run(job: Omit<Extract<Job, { do: 'load' }>, 'id'> | Omit<Extract<Job, { do: 'hear' }>, 'id'> | Omit<Extract<Job, { do: 'loadVoice' }>, 'id'> | Omit<Extract<Job, { do: 'say' }>, 'id'>): Promise<unknown> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
        const w = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        if (e.data.error) w?.fail(new Error(e.data.error)); else w?.ok(e.data.result);
      };
      this.worker.onerror = () => this.close(); // e.g. out of memory: start afresh next time
    }
    const id = this.next++;
    return new Promise((ok, fail) => { this.waiting.set(id, { ok, fail }); this.worker!.postMessage({ ...job, id }); });
  }

  load(key: string, job: () => Promise<Parameters<Helper['run']>[0]>): Promise<unknown> {
    if (this.loaded?.key === key) return this.loaded.done;
    this.close(); // frees the previous language's memory
    const done = job().then((j) => this.run(j));
    const mine = { key, done };
    this.loaded = mine;
    done.catch(() => { if (this.loaded === mine) this.close(); });
    return done;
  }
  use(job: Parameters<Helper['run']>[0]) { return this.run(job); }

  close() {
    this.worker?.terminate();
    this.worker = null;
    this.loaded = null;
    for (const w of this.waiting.values()) w.fail(new Error('stopped'));
    this.waiting.clear();
  }
}
const ears = new Helper();
const mouth = new Helper();

const VOCABS = import.meta.glob('./vocab/*.txt', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

/** If the browser has deleted part of the download, offer it again instead of failing every time. */
function lost(id: PackId, e: unknown): never {
  if ((e as Error).message === 'missing') set(id, NONE);
  throw e;
}

async function loadEars(lang: Lang): Promise<unknown> {
  const p = partner(lang);
  if (p) await checkPack(p);
  // the chosen language must be there: the other model alone would write nonsense
  if (packState(lang).status !== 'ready') throw new Error('missing');
  // always in the same order, so that changing between Hindi and English loads nothing again
  const langs = earsFor(lang).filter((l) => packState(l).status === 'ready').sort();
  const models = async () => Promise.all(langs.map(async (l) => ({ lang: l, vocab: await VOCABS[`./vocab/${l}.txt`]() })));
  return ears.load(langs.join('+'), async () => ({ do: 'load', models: await models() })).catch(async (e) => {
    // which of them has the browser deleted?
    if ((e as Error).message === 'missing') {
      let gone = false;
      for (const l of langs) if (!(await packReady(l).catch(() => false))) { set(l, NONE); gone = true; }
      if (gone && packState(lang).status === 'ready') return loadEars(lang); // the other one still works
    }
    throw e;
  });
}
/** Get ready while the shopkeeper is still speaking. */
export const warmUp = (lang: Lang) => {
  if (insideApp(lang)) { native!.asrLoad({ langs: earsFor(lang).filter(insideApp) }).catch(() => undefined); return; }
  if (packState(lang).status === 'ready') loadEars(lang).catch(() => undefined);
};

const SURE_ENOUGH = -0.2; // Hindi speech scores about -0.05 to -0.17 on the Hindi model; English speech about -0.4
/** The app's own models: features and decoding here (as in the browser), the model itself natively. */
async function transcribeInApp(sound: Float32Array, lang: Lang): Promise<Heard[]> {
  if (sound.length < SAMPLE_RATE / 5) return [];
  const { pcm, cut } = withRunUp(sound);
  const { data, frames, valid } = melFeatures(pcm);
  const features = toBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  const out: Heard[] = [];
  // the chosen language first; the other only when the first is unsure (Hindi alone handles Hinglish)
  for (const l of earsFor(lang).filter(insideApp)) {
    if (out.some((x) => x.sure > SURE_ENOUGH)) break;
    const r = await native!.asrRun({ lang: l, features, frames, valid });
    const bytes = Uint8Array.from(atob(r.scores), (c) => c.charCodeAt(0));
    const scores = afterRunUp(new Float32Array(bytes.buffer, 0, r.time * r.size), r.size, cut);
    const vocab = parseVocab(await VOCABS[`./vocab/${l}.txt`]());
    out.push({ text: decode(scores, r.size, vocab), sure: certainty(scores, r.size, vocab), lang: l, lattice: reread(l) ? latticeOf(scores, r.size) : undefined });
  }
  return out.filter((x) => x.text).sort((x, y) => y.sure - x.sure);
}
function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** What each model heard, the surest first. */
export async function transcribe(pcm: Float32Array, lang: Lang): Promise<Heard[]> {
  const sound = trimSilence(pcm);
  if (insideApp(lang)) return transcribeInApp(sound, lang);
  await loadEars(lang);
  return (await ears.use({ do: 'hear', pcm: sound })) as Heard[];
}

const loadMouth = () => mouth.load('voice', async () => ({ do: 'loadVoice' })).catch((e) => lost('voice', e));
export const VOICE_RATE = 44100;
export const naturalVoice = (lang: Lang): lang is 'hi' | 'en' => (lang === 'hi' || lang === 'en') && packState('voice').status === 'ready';
export async function synthesise(text: string, lang: 'hi' | 'en'): Promise<Float32Array> {
  await loadMouth();
  return (await mouth.use({ do: 'say', text, lang })) as Float32Array;
}
export const warmVoice = () => { if (packState('voice').status === 'ready') loadMouth().catch(() => undefined); };
