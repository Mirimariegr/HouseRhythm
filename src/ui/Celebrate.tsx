import { useEffect, useSyncExternalStore } from 'react';
import { Casi } from './icons';

/** Fiesta al terminar una tarea: puntos, subida de nivel o premio desbloqueado. Corta y sin bloquear. */
export interface Party { points?: number; title: string; sub?: string; big?: boolean }

let current: Party | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function celebrate(p: Party) {
  current = p;
  seq++;
  emit();
  try { navigator.vibrate?.(p.big ? [30, 60, 30] : 25); } catch { /* sin vibración */ }
}

const COLORS = ['var(--brand)', 'var(--sun)', 'var(--sage)', '#e88aa6', '#7fb2e5'];

export function Celebration() {
  const p = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
  const id = seq;
  useEffect(() => {
    if (!p) return;
    const t = setTimeout(() => { if (seq === id) { current = null; emit(); } }, p.big ? 3200 : 1700);
    return () => clearTimeout(t);
  }, [p, id]);
  if (!p) return null;
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <div key={id} className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center" role="status" aria-live="polite">
      {!reduce && (
        <div className="absolute inset-0 overflow-hidden">
          {Array.from({ length: p.big ? 42 : 22 }, (_, i) => (
            <span key={i} className="confetti" style={{
              left: `${(i * 37) % 100}%`,
              background: COLORS[i % COLORS.length],
              animationDelay: `${(i % 7) * 60}ms`,
              animationDuration: `${1100 + (i % 5) * 180}ms`,
              transform: `rotate(${i * 29}deg)`,
            }} />
          ))}
        </div>
      )}
      <button className="party-pop pointer-events-auto card px-6 py-5 flex flex-col items-center text-center gap-1 max-w-[18rem]" onClick={() => { current = null; emit(); }}
        style={{ boxShadow: '0 20px 50px rgba(59,42,34,.25)' }}>
        <Casi size={p.big ? 72 : 56} />
        {p.points !== undefined && <span className="display text-4xl font-black" style={{ color: 'var(--brand)' }}>+{p.points} ⭐</span>}
        <span className="font-extrabold text-lg leading-tight">{p.title}</span>
        {p.sub && <span className="text-sm muted">{p.sub}</span>}
      </button>
    </div>
  );
}
