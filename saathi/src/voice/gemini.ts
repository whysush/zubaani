// Optional online hearing and understanding with Google's Gemini, straight from the page: there is no server.
// The public website is built without any of this (VITE_NO_GEMINI). On localhost the key comes from .env (VITE_GEMINI_KEY; never in the source). Another key can be added in Settings,
// or once by opening the app with #gemini=KEY, and stays in this browser. Without a key, without
// internet, or when Gemini is slow, the voice on the device is used as before.
import { useSyncExternalStore } from 'react';
import { parseUnderstood, promptFor, SCHEMA, Understood } from '../core/understand';
import { ShopData } from '../core/types';

const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions', KEY = 'saathi:gemini';
export const MODEL = 'gemini-3.5-flash-lite';
const MODELS = [MODEL, 'gemini-3.1-flash-lite', 'gemini-3.6-flash']; // a free key has a limit a minute for each model: the next one steps in
const TIMEOUT = 6000, REST = 10000;
/** The key the site was built with, for everyone who opens it. */
const SHARED: string = import.meta.env?.VITE_GEMINI_KEY ?? '', OFF = 'off';
export const hasSharedKey = !!SHARED;
/** False on the public website: no Gemini, and no settings for it. */
export const geminiOffered = !import.meta.env?.VITE_NO_GEMINI;
const watchers = new Set<() => void>();
let key = '', downUntil = 0;
export type GeminiState = 'off' | 'on' | 'refused';
let state: GeminiState = 'off';

function put(k: string, s: GeminiState) { key = k; state = s; watchers.forEach((f) => f()); }
export function setGeminiKey(k: string) {
  const clean = k.trim();
  try { if (clean) localStorage.setItem(KEY, clean); else if (SHARED) localStorage.setItem(KEY, OFF); else localStorage.removeItem(KEY); } catch { /* this visit only */ }
  downUntil = 0; put(clean, clean ? 'on' : 'off');
}
if (typeof window !== 'undefined' && geminiOffered) {
  const m = /[#&]gemini=([^&]+)/.exec(location.hash);
  if (m) { setGeminiKey(decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search); } // out of the address bar at once
  else {
    let k: string | null = null;
    try { k = localStorage.getItem(KEY); } catch { /* no storage */ }
    if (k !== OFF && (k || SHARED)) put(k || SHARED, 'on');
  }
}
export const useGemini = () => useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f); }, () => state);
export const geminiReady = () => state === 'on' && navigator.onLine && Date.now() > downUntil;

export interface Scene { shop: Pick<ShopData, 'customers' | 'subscriptions'>; question?: string }
let scene: () => Scene = () => ({ shop: { customers: [], subscriptions: [] } });
export const setScene = (f: () => Scene) => { scene = f; };

/** Back to the key the site was built with. */
export function turnOnShared() { try { localStorage.removeItem(KEY); } catch { /* this visit only */ } downUntil = 0; put(SHARED, SHARED ? 'on' : 'off'); }

/** 16 kHz mono sound → a WAV file, as base64. */
export function wav64(pcm: Float32Array, rate = 16000): string {
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2)), w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  const b = new Uint8Array(v.buffer); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function callGemini(apiKey: string, sc: Scene, input: { text: string } | { wav: string }, now = new Date(), model = MODEL): Promise<Understood> {
  const r = await fetch(URL_, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(TIMEOUT),
    body: JSON.stringify({
      model, store: false, generation_config: { thinking_level: 'minimal' }, response_format: { type: 'text', mime_type: 'application/json', schema: SCHEMA },
      input: [{ type: 'text', text: promptFor(sc.shop, now, sc.question) }, 'wav' in input ? { type: 'audio', data: input.wav, mime_type: 'audio/wav' } : { type: 'text', text: `The owner typed: ${JSON.stringify(input.text)}` }],
    }),
  });
  if (!r.ok) throw Object.assign(new Error(`Gemini ${r.status}`), { status: r.status, body: (await r.text()).slice(0, 400) });
  const d = await r.json() as { steps?: { type: string; content?: { type: string; text?: string }[] }[] };
  const u = parseUnderstood((d.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).map((c) => c.text ?? '').join(''));
  if (!u) throw new Error('Gemini: not the agreed form');
  return u;
}

/** Null when Gemini could not help: the caller goes on with what is on the device. */
export async function askGemini(input: { text: string } | { pcm: Float32Array }): Promise<Understood | null> {
  if (!geminiReady()) return null;
  const what = 'pcm' in input ? { wav: wav64(input.pcm) } : input, sc = scene();
  for (const model of MODELS) try { return await callGemini(key, sc, what, new Date(), model); } catch (e) {
    const s = (e as { status?: number; body?: string }).status, body = (e as { body?: string }).body ?? '';
    console.warn('Gemini', model, s ?? (e as Error).message);
    if ((s === 429 || s === 404 || (s ?? 0) >= 500) && model !== MODELS[MODELS.length - 1]) continue;
    if (s === 401 || s === 403 || (s === 400 && /api.?key/i.test(body))) put(key, 'refused'); else downUntil = Date.now() + REST;
    return null;
  }
  return null;
}
