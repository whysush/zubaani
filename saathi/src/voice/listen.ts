// Working out, from loudness alone, whether somebody is speaking and when they have finished.
const FRAME_GAP = 250; // a frame that arrives later than this says nothing about the time before it
const MAX_STEP = 100;  // while the page was frozen nobody listened: that time is not silence

export interface SpeechWatch {
  /** Call with the loudness (dBFS) many times a second. */
  hear(db: number, now: number): void;
  heard(): boolean;                    // has anybody spoken yet?
  silentFor(): number;                 // ms of silence measured since the last speech (0 before any)
  speaking(): boolean;
}

export function watchSpeech(): SpeechWatch {
  let floor = 0, started = false, voiced = 0, quiet = 0, spoke = false, prev = 0;
  return {
    hear(db, now) {
      const gap = prev ? now - prev : 0;
      const dt = gap < FRAME_GAP ? gap : 0;
      prev = now;
      // the background level: drops at once, rises slowly (a fan or the street getting louder)
      floor = started ? Math.min(db, floor + dt * 0.003) : db;
      floor = Math.min(-30, Math.max(-75, floor));
      started = true;
      quiet += Math.min(gap, MAX_STEP);
      if (db > floor + 9 && db > -62) {
        voiced += dt;
        if (voiced >= 120) { spoke = true; quiet = 0; }
      } else if (voiced < 120 && db < floor + 4) voiced = 0; // a click or a knock, not speech
    },
    heard: () => spoke,
    silentFor: () => (spoke ? quiet : 0),
    speaking: () => spoke && quiet < 300,
  };
}

/**
 * Chrome on Android can mark unfinished text as final and send it again, longer each time:
 * "Ramesh ke", "Ramesh ke 50", "Ramesh ke 50 likho". That is one sentence, not three.
 */
export function joinPieces(pieces: string[]): string {
  const same = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
  let out = '';
  for (const raw of pieces) {
    const piece = raw.trim();
    if (!piece) continue;
    const a = same(out), b = same(piece);
    if (!a || b === a || b.startsWith(`${a} `)) out = piece;
    else if (!a.startsWith(`${b} `)) out = `${out} ${piece}`;
  }
  return out;
}

export const MAX_MS = 15000;
export const HOLD_MAX_MS = 60000; // a held button records everything; this is only for one that got stuck
const AFTER_SPEECH = 1400, AFTER_ANSWER = 800, NOBODY = 7000, ANSWER_MAX = 9000;

/** hold: until the button is released. tap: until a pause. answer: a short "yes or no?" window. */
export type Mode = 'hold' | 'tap' | 'answer';
export function shouldStop(mode: Mode, w: SpeechWatch, now: number, startedAt: number, windowMs: number): boolean {
  const t = now - startedAt;
  if (mode === 'answer') return (w.heard() && w.silentFor() >= AFTER_ANSWER) || (t >= windowMs && !w.speaking()) || t >= ANSWER_MAX;
  if (mode === 'hold') return t >= HOLD_MAX_MS;
  if (t >= MAX_MS) return true;
  return w.heard() ? w.silentFor() >= AFTER_SPEECH : t >= NOBODY;
}

/** Who hears the next sentence. Standard: the browser's online recogniser, then Gemini, then the device. Smart: Gemini first. */
export function whoHears(o: { smart: boolean; browser: boolean; gemini: boolean }): 'browser' | 'gemini' | 'device' {
  if (o.gemini && (o.smart || !o.browser)) return 'gemini';
  return o.browser ? 'browser' : 'device';
}
