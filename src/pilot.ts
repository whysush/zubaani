// Field-test numbers, kept on this device only: how long an entry takes, how often the app asks
// again, how often entries are corrected. No names, amounts or words are kept: only times and counts.
const KEY = 'zubaani:pilot';
export interface Flow { start: number; end?: number; saved: boolean; asks: number; via: 'mic' | 'text'; lang: string }
interface Data { flows: Flow[]; corrections: number; since: number }

const load = (): Data => {
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (d && Array.isArray(d.flows)) return d; } catch { /* a fresh start */ }
  return { flows: [], corrections: 0, since: Date.now() };
};
const save = (d: Data) => { try { localStorage.setItem(KEY, JSON.stringify({ ...d, flows: d.flows.slice(-500) })); } catch { /* full: these numbers are not essential */ } };

let open: Flow | null = null;
let pressedAt = 0;
/** The mic was pressed: an entry spoken next starts its clock here. */
export const micPressed = () => { pressedAt = Date.now(); };

/** Called for every turn of the conversation. */
export function turn(o: { startsFlow: boolean; via: 'mic' | 'text'; lang: string; asked: boolean; savedMoney: boolean; over: boolean }) {
  const now = Date.now();
  if (o.startsFlow || !open) {
    const start = o.via === 'mic' && pressedAt && now - pressedAt < 60000 ? pressedAt : now;
    open = { start, saved: false, asks: 0, via: o.via, lang: o.lang };
  }
  if (o.asked) open.asks++;
  if (o.savedMoney) open.saved = true;
  if (o.over) {
    const d = load();
    d.flows.push({ ...open, end: now });
    save(d);
    open = null;
  }
}
export function corrected() { const d = load(); d.corrections++; save(d); }
export function resetPilot() { localStorage.removeItem(KEY); open = null; }

const pct = (xs: number[], p: number) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
export function pilotSummary() {
  const d = load();
  const saved = d.flows.filter((f) => f.saved && f.end);
  const times = saved.map((f) => (f.end! - f.start) / 1000);
  return {
    since: d.since, conversations: d.flows.length, entries: saved.length,
    medianSeconds: Math.round(pct(times, 0.5) * 10) / 10, p90Seconds: Math.round(pct(times, 0.9) * 10) / 10,
    askedAgain: d.flows.length ? d.flows.filter((f) => f.asks > 0).length / d.flows.length : 0,
    corrections: d.corrections, correctionRate: saved.length ? d.corrections / saved.length : 0,
    byVoice: d.flows.length ? d.flows.filter((f) => f.via === 'mic').length / d.flows.length : 0,
    export: () => JSON.stringify({ app: 'zubaani', kind: 'field-test-numbers', exported: new Date().toISOString(), ...d }, null, 1),
  };
}
