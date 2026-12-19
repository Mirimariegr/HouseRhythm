import { isAway, isUnassigned, type DateStr, type Household, type Member, type ScheduledBlock, type Task, type UnplacedTask } from '../model';
import { t as tx } from '../../i18n';
import { toMin, weekday } from '../time';
import { ceilTo, freeGaps } from '../intervals';
import { defaultIcon } from '../library';
import { busyOf, carersOn, occupy, type DayCtx, type PlanCtx } from './context';
import { markWarning } from './expandCommitments';

const STEP = 5;
export const DEFAULT_MIN_CHUNK = 25;
export const DEFAULT_MAX_CHUNK = 90;

interface Occurrence {
  task: Task;
  /** Día fijo (tarea con fecha o recurrente) o null = primer día que quepa. */
  date: DateStr | null;
}

/** Paso 3: tareas flexibles en el primer hueco libre. */
export function placeTasks(
  days: DayCtx[],
  plan: PlanCtx,
  household: Household,
  tasks: Task[],
  weekStart: DateStr,
  today: DateStr,
  nowMin?: number,
): { unplaced: UnplacedTask[]; pending: Task[] } {
  // Hoy, lo que la app sugiere empieza después de ahora (lo aceptado o hecho se queda donde está).
  const notBefore = (t: Task, date: DateStr) =>
    nowMin !== undefined && date === today && !t.accepted && !t.done && !t.doneDates?.includes(date) ? ceilTo(nowMin, 15) : undefined;
  const dates = days.map((d) => d.date);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const dated: Occurrence[] = [];
  const undated: Occurrence[] = [];

  const pending: Task[] = [];
  for (const t of tasks) {
    if (isUnassigned(t)) {
      // Sin dueño ni responsable: espera a que alguien la asigne (a mano o con el organizador).
      const inWeek = t.date ? byDate.has(t.date) : (t.weekOf ?? weekStartOfToday(today, dates, weekStart)) === weekStart;
      if (inWeek && !t.done) pending.push(t);
      continue;
    }
    if (t.repeatWeekdays && t.repeatWeekdays.length > 0) {
      for (const d of dates) {
        if (t.repeatWeekdays.includes(weekday(d)) && (!t.date || d >= t.date)) dated.push({ task: t, date: d });
      }
    } else if (t.date) {
      if (byDate.has(t.date)) dated.push({ task: t, date: t.date });
    } else if ((t.weekOf ?? weekStartOfToday(today, dates, weekStart)) === weekStart) {
      undated.push({ task: t, date: null });
    }
  }

  // Primero lo concreto (aceptado, de un bloque); lo divisible rellena los huecos que queden.
  const rank = (t: Task) => (t.accepted && !t.splittable ? 0 : t.splittable ? 2 : 1);
  dated.sort((a, b) => rank(a.task) - rank(b.task));
  undated.sort((a, b) => rank(a.task) - rank(b.task));
  const unplaced: UnplacedTask[] = [];
  for (const occ of dated) {
    const left = placeOn(byDate.get(occ.date!)!, plan, household, occ.task, occ.task.durationMin, notBefore(occ.task, occ.date!));
    if (left > 0) unplaced.push({ task: occ.task, date: occ.date!, remainingMin: left });
  }
  const from = today > weekStart ? today : weekStart;
  for (const occ of undated) {
    let left = occ.task.durationMin;
    for (const d of dates) {
      if (d < from || left <= 0) continue;
      left = placeOn(byDate.get(d)!, plan, household, occ.task, left, notBefore(occ.task, d));
    }
    if (left > 0) unplaced.push({ task: occ.task, remainingMin: left });
  }
  return { unplaced, pending };
}

/** Tareas sin weekOf pertenecen a la semana de hoy. */
function weekStartOfToday(today: DateStr, dates: DateStr[], weekStart: DateStr): DateStr | null {
  return dates.includes(today) ? weekStart : null;
}

/** Coloca `minutes` de la tarea en el día. Devuelve los minutos que no han cabido. */
function placeOn(day: DayCtx, plan: PlanCtx, household: Household, task: Task, minutes: number, notBefore?: number): number {
  const owner = task.memberId ? plan.members.get(task.memberId) : undefined;
  let doers: Member[];
  if (task.assigneeId) {
    const a = plan.members.get(task.assigneeId);
    doers = a && !isAway(a, day.date) ? [a] : [];
  } else if (owner?.kind === 'person') {
    doers = isAway(owner, day.date) ? [] : [owner];
  } else {
    const pool = task.candidates?.length ? carersOn(plan, day.date).filter((c) => task.candidates!.includes(c.id)) : carersOn(plan, day.date);
    doers = [...pool].sort(
      (a, b) => (day.load.get(a.id) ?? 0) - (day.load.get(b.id) ?? 0) || a.order - b.order,
    );
  }

  const from = Math.max(toMin(task.windowStart || '08:00'), notBefore ?? 0);
  const to = toMin(task.windowEnd || '21:00');
  const buffer = household.bufferMin ?? 0;
  const done = task.done || !!task.doneDates?.includes(day.date);
  let left = minutes;

  for (const doer of doers) {
    if (left <= 0) break;
    const busy = [...busyOf(day, doer.id)];
    if (owner && owner.id !== doer.id) busy.push(...busyOf(day, owner.id));
    const gaps = freeGaps(busy, from, to, buffer);

    if (!task.splittable) {
      for (const g of gaps) {
        const start = ceilTo(g.start, STEP);
        if (start + left <= g.end) {
          put(day, plan, task, owner, doer, start, start + left, done);
          left = 0;
          break;
        }
      }
      continue;
    }

    const minChunk = task.minChunkMin ?? DEFAULT_MIN_CHUNK;
    const maxChunk = task.maxChunkMin ?? DEFAULT_MAX_CHUNK;
    for (const g of gaps) {
      let cursor = ceilTo(g.start, STEP);
      while (left > 0) {
        const avail = g.end - cursor;
        const len = Math.min(left, maxChunk, avail - (avail % STEP));
        if (len <= 0 || (len < minChunk && len < left)) break;
        put(day, plan, task, owner, doer, cursor, cursor + len, done);
        left -= len;
        cursor = ceilTo(cursor + len + buffer, STEP);
      }
      if (left <= 0) break;
    }
  }
  // Hora elegida a mano (aceptada, franja justa): se respeta aunque se solape, y se avisa.
  const pinned = task.accepted && !task.splittable && to - from === task.durationMin;
  if (left > 0 && pinned && doers.length) {
    const b = put(day, plan, task, owner, doers[0], from, from + left, done);
    markWarning(b, tx('A esa hora ya hay otra cosa'));
    left = 0;
  }
  return left;
}

function put(day: DayCtx, plan: PlanCtx, task: Task, owner: Member | undefined, doer: Member, start: number, end: number, done: boolean) {
  const memberId = owner?.id ?? doer.id;
  const caregiverId = owner && owner.id !== doer.id ? doer.id : undefined;
  const block: ScheduledBlock = {
    id: `task:${task.id}:${day.date}:${start}`,
    date: day.date,
    start,
    end,
    title: task.title,
    icon: task.icon ?? defaultIcon(task.title, 'task'),
    level: 'flexible',
    memberId,
    caregiverId,
    needsCare: !!caregiverId,
    sourceType: 'task',
    sourceId: task.id,
    done,
    suggested: !task.accepted && !done,
  };
  day.blocks.push(block);
  occupy(day, plan, doer.id, start, end, task.title);
  if (caregiverId) occupy(day, plan, memberId, start, end, task.title);
  return block;
}
