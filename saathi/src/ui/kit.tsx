// Small shared pieces, so that every screen looks the same.
import { ReactNode, useId } from 'react';

const PATHS = {
  book: 'M5 4.5A1.5 1.5 0 0 1 6.500 3H19v18H6.500A1.500 1.500 0 0 1 5 19.500zM5 17.500h14M9 7.500h6',
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 1.500-2M4 12l1 1 1.500-2M4 18l1 1 1.500-2',
  check: 'M12 3l7 3v5c0 4.500-3 8-7 10-4-2-7-5.500-7-10V6zM9 12l2 2 4-4',
  gear: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  pin: 'M12 21s7-6 7-11.500a7 7 0 0 0-14 0C5 15 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  send: 'M5 12h14M13 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v6h14v-6',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  repeat: 'M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  phone: 'M6 3h4l2 5-2.500 1.500a11 11 0 0 0 5 5L16 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z',
  note: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  flag: 'M6 21V4h12l-3 4 3 4H6',
  chat: 'M4 20l1.500-4.500A8 8 0 1 1 8.500 19zM9 10h6M9 13h4',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z',
  // trades
  store: 'M4 9l1.500-5h13L20 9M4 9h16M4 9v11h16V9M9 20v-6h6v6M4 9a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0A2.700 2.700 0 0 0 20 9',
  scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.500 7.500L20 18M8.500 16.500L20 6',
  tiffin: 'M6 8h12v3H6zM6 11h12v4H6zM6 15h12v4a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM9 8V5a3 3 0 0 1 6 0v3',
  shirt: 'M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z',
  needle: 'M19 5L7 17M17 3l4 4M5 19l2-2M19 5a1.500 1.500 0 1 0-2-2M4 13c3-1 5 1 4 4s1 4 4 3',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v6',
  bottle: 'M9 2h6M10 2v4L7 9v12h10V9l-3-3V2M7 13h10',
  wrench: 'M14.500 6.500a4 4 0 0 0 5 5L12 19a2.100 2.100 0 0 1-3-3l7.500-7.500a4 4 0 0 0-2-2zM14.500 6.500L17 4l3 3-2.500 2.500',
  cake: 'M4 21h16M5 21v-7h14v7M5 17c2 1.500 4 1.500 7 0s5-1.500 7 0M12 14V10M12 7a1.500 1.500 0 0 0 1.500-1.500C13.500 4.500 12 3 12 3s-1.500 1.500-1.500 2.500A1.500 1.500 0 0 0 12 7z',
  hammer: 'M14 6l4 4M12 8l-9 9 3 3 9-9M12 8l3-3a3 3 0 0 1 4 0l2 2-3 3',
  dumbbell: 'M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  // screens
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M2 12h2M20 12h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400',
  briefcase: 'M3 8h18v12H3zM8 8V5h8v3M3 13h18',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.500a4 4 0 0 1 0 7.500M22 21a7 7 0 0 0-4-6.300',
  wallet: 'M3 6h15v3M3 6v13h18V9H3M16 14h2',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11',
  chevron: 'M9 5l7 7-7 7',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  whatsapp: 'M4 20l1.300-4A8 8 0 1 1 8 18.700zM9 9.500c0 3 2.500 5.500 5.500 5.500l1-1.500-2-1-1 .800c-.800-.400-1.400-1-1.800-1.800l.800-1-1-2L9 9.500z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.500 2.500 3.500 5.500 3.500 9s-1 6.500-3.500 9c-2.500-2.500-3.500-5.500-3.500-9s1-6.500 3.500-9z',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  // revamp
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  clip: 'M7 4h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 3h6v3H9z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  cash: 'M5.5 6h13A2.5 2.5 0 0 1 21 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-8A2.5 2.5 0 0 1 5.5 6zM12 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  keyboard: 'M5 6h14a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 19 18H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8',
  listen: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7',
  bubble: 'M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z',
  tick: 'M5 12.5l4.5 4.5L19 7',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className = '', stroke = 1.8 }: { name: IconName; size?: number; className?: string; stroke?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A text box that always keeps its label, also once it is filled in. */
export function Field({ label, error, children }: { label: ReactNode; error?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={`mb-1 block text-sm font-medium ${error ? 'text-red-700' : 'text-muted'}`}>{label}</label>
      {children(id)}
    </div>
  );
}

/** The first letter (a whole syllable in Indian scripts). */
export function Avatar({ name, size = 'h-10 w-10' }: { name: string; size?: string }) {
  const first = name.match(/\p{L}\p{M}*/u)?.[0] ?? '#';
  return <span aria-hidden data-initial={first.toUpperCase()} className={`avatar grid ${size} shrink-0 place-items-center rounded-full bg-fill font-bold text-ink`} />;
}

export const Title = ({ children }: { children: ReactNode }) => <h2 className="sec">{children}</h2>;

/** The on/off switch: 52×32, ink when on. */
export const Switch = ({ on }: { on: boolean }) => (
  <span aria-hidden dir="ltr" className={`relative inline-block h-8 w-[52px] shrink-0 rounded-full transition ${on ? 'bg-ink' : 'bg-off'}`}>
    <span className={`absolute top-[3px] h-[26px] w-[26px] rounded-full bg-white shadow-sm transition-all ${on ? 'left-[23px]' : 'left-[3px]'}`} />
  </span>
);

/** A grouped list on a soft block, for Settings. */
export function Group({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="sec">{title}</h2>}
      <div className="rounded-[22px] bg-fill px-4 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-[#E9E9E6]">{children}</div>
    </section>
  );
}
