import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { t, t as tx } from '../i18n';
import type { HouseData, ScheduledBlock } from '../core/model';
import { progressFor } from '../core/checklist';
import { sourceOf } from './blockInfo';
import { toggleTaskDone } from './doneToggle';
import { useUi } from './ctx';
import { useFeatures } from './features';

/** Sesión de foco: «Empezar» un bloque con cuenta atrás y aviso a falta de 5 minutos. */
export interface FocusSession {
  blockId: string;
  sourceType: ScheduledBlock['sourceType'];
  sourceId: string;
  date: string;
  occurrence?: string;
  title: string;
  icon?: string;
  firstStep?: string;
  startedAt: number;
  endAt: number;
  warned?: boolean;
}

const KEY = 'houserhythm:focus';
const WARN_MS = 5 * 60_000;
const listeners = new Set<() => void>();
let cache: FocusSession | null | undefined;

function read(): FocusSession | null {
  if (cache !== undefined) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { cache = null; }
  return cache ?? null;
}
function write(s: FocusSession | null) {
  cache = s;
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
  listeners.forEach((l) => l());
}
export function useFocus() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => null);
}

export function startFocus(data: HouseData, b: ScheduledBlock, minutes: number) {
  const src = sourceOf(data, b);
  const now = Date.now();
  write({
    blockId: b.id, sourceType: b.sourceType, sourceId: b.sourceId, date: b.date, occurrence: b.occurrence,
    title: b.title, icon: b.icon, firstStep: src && 'firstStep' in src ? src.firstStep : undefined,
    startedAt: now, endAt: now + Math.max(1, minutes) * 60_000,
  });
  // Pedir permiso para avisar aunque la app esté en segundo plano.
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}
export const stopFocus = () => write(null);

function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.35].forEach((t, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = i ? 880 : 660; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.32);
    });
  } catch { /* sin audio */ }
}

function notify(text: string) {
  chime();
  navigator.vibrate?.([200, 100, 200]);
  if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try { new Notification('HouseRhythm', { body: text, icon: `${import.meta.env.BASE_URL}icon.svg` }); } catch { /* algunos móviles solo desde el service worker */ }
  }
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};

/** Pantalla de foco (o una píldora pequeña si se minimiza). Vive en App para que no se pierda al cambiar de pestaña. */
export function FocusOverlay({ data, plan }: { data: HouseData; plan: { days: { blocks: ScheduledBlock[] }[] } }) {
  const s = useFocus();
  const ui = useUi();
  const [now, setNow] = useState(Date.now());
  const [small, setSmall] = useState(false);
  const ended = useRef(false);
  useEffect(() => {
    if (!s) return;
    ended.current = Date.now() >= s.endAt;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [s]);
  useEffect(() => {
    if (!s) return;
    const left = s.endAt - now;
    if (left <= WARN_MS && left > 0 && !s.warned) {
      write({ ...s, warned: true });
      notify(tx('Quedan 5 minutos de «{title}». Ve cerrando.', { title: s.title }));
      setSmall(false);
    }
    if (left <= 0 && !ended.current) { ended.current = true; notify(tx('Se acabó el tiempo de «{title}».', { title: s.title })); setSmall(false); }
  }, [now, s]);
  if (!s) return null;

  const left = s.endAt - now;
  const total = s.endAt - s.startedAt;
  const pct = Math.min(100, Math.max(0, ((total - left) / total) * 100));
  const block = plan.days.flatMap((d) => d.blocks).find((b) => b.id === s.blockId)
    ?? plan.days.flatMap((d) => d.blocks).find((b) => b.sourceId === s.sourceId && b.date === s.date);
  const src = sourceOf(data, s);
  const check = src ? progressFor(src, s.occurrence ?? s.date) : undefined;
  const warn = left <= WARN_MS;
  const over = left <= 0;
  const add = (min: number) => write({ ...s, endAt: Math.max(Date.now(), s.endAt) + min * 60_000, warned: false });
  const finish = () => {
    if (block && s.sourceType === 'task' && !block.done) toggleTaskDone(data, block);
    stopFocus();
  };

  if (small) {
    return (
      <button className="fixed z-40 left-1/2 -translate-x-1/2 top-3 rounded-full px-4 py-2 shadow-lg flex items-center gap-2 font-semibold"
        style={{ background: warn ? 'var(--sun)' : 'var(--brand)', color: warn ? 'var(--ink)' : 'white', paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
        onClick={() => setSmall(false)} aria-label={`Volver a ${s.title}`}>
        <span>{s.icon ?? '⏱️'}</span><span className="max-w-[10rem] truncate">{s.title}</span><span className="mono">{over ? '0:00' : mmss(left)}</span>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center" role="dialog" aria-modal="true" aria-label={`Foco: ${s.title}`}
      style={{ background: warn ? 'var(--sun-soft)' : 'linear-gradient(180deg, var(--sage-soft) 0%, var(--bg) 75%)' }}>
      <div className="w-full max-w-sm flex flex-col items-center gap-4">
        <div className="text-sm font-bold" style={{ color: warn ? 'var(--warn)' : 'var(--sage)' }}>{over ? tx('Se acabó el tiempo') : warn ? tx('Quedan 5 minutos: ve cerrando') : tx('Solo esto, ahora.')}</div>
        <h2 className="display text-3xl font-black leading-tight">{s.title}</h2>
        {s.firstStep && !warn && (
          <div className="rounded-2xl p-3 text-sm w-full" style={{ background: 'var(--card)' }}>
            <div className="eyebrow mb-0.5">{t('Primer paso')}</div>{s.firstStep}
          </div>
        )}
        <div className="relative w-64 h-64 my-2">
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden>
            <circle cx="50" cy="50" r="45" fill="none" stroke="color-mix(in srgb, var(--sage) 18%, transparent)" strokeWidth="6" />
            {pct > 0.5 && <circle cx="50" cy="50" r="45" fill="none" stroke={warn ? 'var(--sun)' : 'var(--sage)'} strokeWidth="6" strokeLinecap="round"
              strokeDasharray={`${(pct / 100) * 282.7} 282.7`} style={{ transition: 'stroke-dasharray 1s linear' }} />}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {s.icon && <span className="text-5xl leading-none mb-1">{s.icon}</span>}
            <span className="mono text-4xl" role="timer" aria-live="off">{over ? '0:00' : mmss(left)}</span>
            {check && <span className="text-sm muted mt-1">✅ {check[0]}/{check[1]}</span>}
          </div>
        </div>
        <div className="flex flex-col gap-2 w-full">
          <button className="btn" style={{ background: 'var(--sage)', color: 'var(--card)' }} onClick={finish}>{s.sourceType === 'task' ? tx('Ya está') : tx('Terminar')}</button>
          {(warn || over) && <button className="btn btn-ghost" onClick={() => add(10)}>{t('10 minutos más')}</button>}
          <div className="grid grid-cols-2 gap-2">
            {block && <button className="btn btn-ghost" onClick={() => { setSmall(true); ui.openBlock(block); }}>{check ? tx('Checklist') : tx('Detalles')}</button>}
            <button className={`btn btn-ghost ${block ? '' : 'col-span-2'}`} onClick={() => setSmall(true)}>{t('Minimizar')}</button>
          </div>
          <button className="text-sm underline muted mt-1" onClick={stopFocus}>{t('Salir sin terminar')}</button>
        </div>
      </div>
    </div>
  );
}

/** Botón «Empezar»: arranca el foco hasta el final del bloque. */
export function StartButton({ data, block, nowMin, className = '' }: { data: HouseData; block: ScheduledBlock; nowMin: number; className?: string }) {
  const s = useFocus();
  const on = useFeatures().focus;
  const running = s?.blockId === block.id;
  if (!on) return null;
  const minutes = block.start <= nowMin ? block.end - nowMin : block.end - block.start;
  return (
    <button className={`btn btn-primary ${className}`} disabled={running}
      onClick={() => startFocus(data, block, minutes)}>
      {running ? tx('En marcha') : tx('¡Vamos!')}
    </button>
  );
}
