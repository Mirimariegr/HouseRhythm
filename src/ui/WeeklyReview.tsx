import { useState } from 'react';
import type { DayPlan, Member } from '../core/model';
import { fmt, weekday } from '../core/time';
import { planSlot } from '../core/reminders';
import { t } from '../i18n';
import { useUi } from './ctx';
import { Icon } from './icons';

/** Plan tipo «Organizar la semana que viene» / «Revisar la semana». */
export const REVIEW_RE = /(organiza|revisa|planifica|prepara).*semana/i;
const KEY = 'houserhythm:review-done';

/** Hora de organizar la semana: el plan de revisión si existe; si no, el día y la hora que haya elegido la persona. */
export function reviewTime(day: DayPlan, me?: Member): { start: number } | undefined {
  const b = day.blocks.find((x) => REVIEW_RE.test(x.title));
  if (b) return { start: b.start };
  const slot = planSlot(me);
  if (weekday(day.date) === slot.day) return { start: slot.min };
  return undefined;
}

const doneToday = (today: string) => { try { return localStorage.getItem(KEY) === today; } catch { return false; } };
export const markReviewed = (today: string) => { try { localStorage.setItem(KEY, today); } catch { /* sin almacenamiento */ } };

export function weeklyDue(day: DayPlan, today: string, nowMin: number, me?: Member): boolean {
  if (me && me.weeklyReminder === false) return false;
  const r = reviewTime(day, me);
  return !!r && !doneToday(today) && day.date === today && nowMin >= r.start;
}

/** En «Ahora», a la hora elegida: botón a «Organizar la semana» (5 minutos, guiado). */
export function WeeklyReview({ day, today, nowMin, me, onDone }: { day: DayPlan; today: string; nowMin: number; me?: Member; onDone?: () => void }) {
  const ui = useUi();
  const [done, setDone] = useState(() => doneToday(today));
  const b = reviewTime(day, me);
  if (!b || done || nowMin < b.start) return null;
  const close = () => { markReviewed(today); setDone(true); onDone?.(); };
  return (
    <section className="rounded-[1.4rem] p-5" style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-3xl">🗓️</span>
        <button aria-label={t('Ahora no')} className="opacity-80" onClick={close}><Icon name="x" size={18} /></button>
      </div>
      <p className="display text-xl font-bold mt-1">{t('🗓️ Toca organizar la semana').replace('🗓️ ', '')}</p>
      <p className="text-sm mt-1 opacity-90">{fmt(b.start)} · {t('Son 5 minutos: reparto de casa y un vistazo a la agenda.')}</p>
      <button className="btn w-full mt-3" style={{ background: 'var(--card)', color: 'var(--brand)' }} onClick={() => ui.openPlanWeek()}>
        {t('Empezar')}
      </button>
    </section>
  );
}
