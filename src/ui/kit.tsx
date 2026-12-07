// Small shared pieces, so that every screen looks the same.
import { ReactNode, useId } from 'react';

const PATHS = {
  book: 'M5 4.5A1.5 1.5 0 0 1 6.500 3H19v18H6.500A1.500 1.500 0 0 1 5 19.500zM5 17.500h14M9 7.500h6',
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 1.500-2M4 12l1 1 1.500-2M4 18l1 1 1.500-2',
  check: 'M12 3l7 3v5c0 4.500-3 8-7 10-4-2-7-5.500-7-10V6zM9 12l2 2 4-4',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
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
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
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
  return <span aria-hidden data-initial={first.toUpperCase()} className={`avatar grid ${size} shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand-700`} />;
}

export const Title = ({ children }: { children: ReactNode }) => <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{children}</h2>;
