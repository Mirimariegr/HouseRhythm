/** Iconos de línea propios (24×24, trazo 1.8). Siguen el color del texto. */
const P: Record<string, string> = {
  now: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  calendar: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM8 13h2M8 16.5h2M13 13h2',
  cart: 'M3 4h2.2l2.1 10.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L19.5 8H6.1M10 19.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM18 19.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
  family: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5M16 11a2.5 2.5 0 1 0 0-5M17.5 14.2c1.7.6 2.7 2.2 3 4.8',
  home: 'M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1v-8.5Z',
  menu: 'M4 7h16M4 12h16M4 17h10',
  food: 'M7 3v7M5 3v5a2 2 0 0 0 4 0V3M7 10v11M16 21V3c-2 1.5-3 4-3 7 0 2 1 3 3 3',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0',
  plus: 'M12 5v14M5 12h14',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6 6 18',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  note: 'M6 4h9l4 4v12H6zM15 4v4h4M9 12h6M9 16h4',
  list: 'M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
  invite: 'M4 6h16v12H4zM4 7l8 6 8-6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.4-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z',
  book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4ZM5 17a3 3 0 0 1 3-3h10',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  skip: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.6 5.6l12.8 12.8',
  swap: 'M7 7h12l-3-3M17 17H5l3 3',
  clock: 'M12 7v5h4M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  star: 'M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6L12 4Z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  ribbon: 'M4 7h9M4 12h14M4 17h6',
  alert: 'M12 4 2.8 20h18.4L12 4ZM12 10v4.5M12 17.5h.01',
  tasks: 'M9 6h11M9 12h11M9 18h11M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5 2.5-2.5',
  chat: 'M4 5h16v11H9l-5 4V5ZM8 9.5h8M8 12.5h5',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  stop: 'M7 7h10v10H7z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 20, className = '', strokeWidth = 1.8 }: { name: IconName | string; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={P[name] ?? ''} />
    </svg>
  );
}

/** Marca de HouseRhythm: casa con la línea de ritmo. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="var(--brand)" />
      <path d="M16 32 32 18l16 14v14a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4Z" fill="#fff7ee" />
      <path d="M12 32 32 14l20 18" fill="none" stroke="#f2c27a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26.5" cy="37" r="2.4" fill="#3b2a22" />
      <circle cx="37.5" cy="37" r="2.4" fill="#3b2a22" />
      <path d="M27.5 43q4.5 4 9 0" fill="none" stroke="#3b2a22" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** Casi, la casita de la app: saluda en «Ahora». */
export function Casi({ size = 56, mood = 'happy' }: { size?: number; mood?: 'happy' | 'calm' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M9 31 32 11l23 20v23a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4Z" fill="var(--sun)" />
      <path d="M5 32 32 8l27 24" fill="none" stroke="var(--brand)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      {mood === 'calm' ? (
        <>
          <path d="M20 39q4 3 8 0M36 39q4 3 8 0" fill="none" stroke="#3b2a22" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M28 47q4 2.5 8 0" fill="none" stroke="#3b2a22" strokeWidth="2.8" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="24" cy="38" r="3.2" fill="#3b2a22" />
          <circle cx="40" cy="38" r="3.2" fill="#3b2a22" />
          <path d="M25 46q7 6 14 0" fill="none" stroke="#3b2a22" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
      <circle cx="18.5" cy="45" r="3.2" fill="var(--brand)" opacity=".35" />
      <circle cx="45.5" cy="45" r="3.2" fill="var(--brand)" opacity=".35" />
    </svg>
  );
}
