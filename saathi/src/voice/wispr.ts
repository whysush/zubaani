// Optional: Wispr Flow API transcription (only when the server has WISPR_API_KEY).
// Converts recorded audio to 16 kHz mono WAV, as the API requires.

import { native } from './native';

let available = false;
export const wisprAvailable = () => available;

export async function checkWispr(): Promise<boolean> {
  // the API needs our own server: not there in the Android app or on GitHub Pages
  if (native || import.meta.env.BASE_URL !== '/') return false;
  try {
    const r = await fetch('/api/status');
    available = !!(await r.json()).wispr;
  } catch { available = false; }
  return available;
}

export async function toWav16k(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(buf);
  ctx.close();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  w(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  const bytes = new Uint8Array(out.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Returns the transcript, or null if the API is off / failed (caller falls back to browser speech). */
export async function wisprTranscribe(blob: Blob, dictionary: string[], lang: string): Promise<string | null> {
  if (!available) return null;
  try {
    const audio = await toWav16k(blob);
    const r = await fetch('/api/transcribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audio, dictionary, lang }) });
    if (!r.ok) return null;
    return ((await r.json()).text as string) || null;
  } catch { return null; }
}
