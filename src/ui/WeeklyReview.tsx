import { useState } from 'react';
import type { DayPlan } from '../core/model';
import { addDays, fmt, startOfWeek, weekday } from '../core/time';
import { shortDate } from '../i18n';
import { useUi } from './ctx';
import { Icon } from './icons';

/** Plan tipo «Organizar la semana que viene» / «Revisar la semana». */
export const REVIEW_RE = /(organiza|revisa|planifica|prepara).*semana/i;
const KEY = 'houserhythm:review-done';

/** Cuando llega la hora del plan de organizar la semana: botón directo al organizador con la semana siguiente. */
/** Hora del aviso de organizar la semana: el plan de revisión si existe; si no, el domingo a las 17:00. */
export function reviewTime(day: DayPlan): { start: number; title: string } | undefined {
  const b = day.blocks.find((x) => REVIEW_RE.test(x.title));
  if (b) return { start: b.start, title: b.title };
  if (weekday(day.date) === 0) return { start: REVIEW_DEFAULT_MIN, title: 'Organizar la semana que viene' };
  return undefined;
}
export const REVIEW_DEFAULT_MIN = 17 * 60;

export function weeklyDue(day: DayPlan, today: string, nowMin: number): boolean {
  const r = reviewTime(day);
  let done = false;
  try { done = localStorage.getItem(KEY) === today; } catch { /* sin almacenamiento */ }
  return !!r && !done && day.date === today && nowMin >= r.start;
}

export function WeeklyReview({ day, today, nowMin, onDone }: { day: DayPlan; today: string; nowMin: number; onDone?: () => void }) {
  const ui = useUi();
  const [done, setDone] = useState(() => { try { return localStorage.getItem(KEY) === today; } catch { return false; } });
  const b = reviewTime(day);
  if (!b || done || nowMin < b.start) return null;
  const next = addDays(startOfWeek(today), 7);
  const close = () => { try { localStorage.setItem(KEY, today); } catch { /* sin almacenamiento */ } setDone(true); onDone?.(); };
  return (
    <section className="rounded-[1.4rem] p-5" style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-3xl">🗓️</span>
        <button aria-label="Ya está" className="opacity-80" onClick={close}><Icon name="x" size={18} /></button>
      </div>
      <p className="display text-xl font-bold mt-1">Toca organizar la semana que viene</p>
      <p className="text-sm mt-1 opacity-90">{b.title} · {fmt(b.start)}. Del {shortDate(next)} al {shortDate(addDays(next, 6))}: el organizador mira conflictos, ausencias y tareas sin asignar.</p>
      <button className="btn w-full mt-3" style={{ background: 'var(--card)', color: 'var(--brand)' }}
        onClick={() => { close(); ui.openOrganizer(`Organicemos la semana que viene (del ${next}). Revisa conflictos y ausencias, reparte las tareas sin asignar y propón huecos para descansar. Pregúntame lo que necesites saber.`, next, 'Organicemos la semana que viene'); }}>
        <Icon name="chat" size={18} /> Abrir el organizador
      </button>
    </section>
  );
}
