import type { DateStr, HouseData, ScheduledBlock } from './model';
import { buildWeek } from './planner/buildWeek';
import { addDays, startOfWeek } from './time';
import { t } from '../i18n';

/** Prefijo del aviso «Pausa en «…»» en el idioma actual (lo pone placeRoutines). */
const PAUSE = t('Pausa en «{pauseIn}»', { pauseIn: '' }).split('«')[0];

export interface Coverage {
  /** Bloques que necesitan compañía y se han quedado sin nadie. */
  uncovered: ScheduledBlock[];
  /** Bloques que se cubren con una pausa en un trabajo interrumpible. */
  pauses: ScheduledBlock[];
  /** Tareas de alguien que estará fuera y no se han podido colocar. */
  unplaced: { title: string; date?: DateStr }[];
}

/** Qué queda sin cubrir entre dos fechas (máximo 5 semanas), desde hoy. */
export function coverageBetween(data: HouseData, from: DateStr, to: DateStr, today: DateStr, nowMin?: number): Coverage {
  const start = from < today ? today : from;
  const out: Coverage = { uncovered: [], pauses: [], unplaced: [] };
  if (to < start) return out;
  let ws = startOfWeek(start);
  for (let i = 0; i < 5 && ws <= to; i++, ws = addDays(ws, 7)) {
    const plan = buildWeek({ ...data, weekStart: ws, today, nowMin });
    for (const d of plan.days) {
      if (d.date < start || d.date > to) continue;
      for (const b of d.blocks) {
        if (b.needsCare && !b.caregiverId && b.level !== 'travel') out.uncovered.push(b);
        else if (b.warning?.startsWith(PAUSE)) out.pauses.push(b);
      }
    }
    for (const u of plan.unplacedTasks) if (!u.date || (u.date >= start && u.date <= to)) out.unplaced.push({ title: u.task.title, date: u.date });
  }
  return out;
}
