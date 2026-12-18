import type { Commitment, HouseData, Routine, RoutineException, Task } from './model';
import { fmt, isValidTime, toMin } from './time';

type Fixed = { coll: 'commitments' | 'routines' | 'exceptions' | 'tasks'; item: Commitment | Routine | RoutineException | Task };

const ok = (t?: string) => !!t && isValidTime(t);
const plus = (t: string, min: number) => fmt(Math.min(24 * 60, toMin(t) + Math.max(5, min)));
const lenOf = (s?: string, e?: string, fallback = 60) => (ok(s) && ok(e) ? Math.max(5, toMin(e!) - toMin(s!)) : fallback);

/**
 * Arregla horas estropeadas («NaN:NaN») para que la app no se quede en blanco.
 * Si la hora de inicio está bien, el fin se recalcula con la duración habitual; si no, se quita lo roto.
 */
export function repairTimes(data: HouseData): { data: HouseData; fixed: Fixed[] } {
  const fixed: Fixed[] = [];
  const commitments = data.commitments.map((c) => {
    let n = c;
    const len = lenOf(c.start, c.end);
    if (!ok(c.start)) n = { ...n, start: '09:00' };
    if (!ok(n.end)) n = { ...n, end: plus(n.start, len) };
    if (c.moves?.some((m) => !ok(m.start) || !ok(m.end))) {
      n = { ...n, moves: c.moves.filter((m) => ok(m.start)).map((m) => (ok(m.end) ? m : { ...m, end: plus(m.start, len) })) };
    }
    if (n !== c) fixed.push({ coll: 'commitments', item: n });
    return n;
  });
  const routines = data.routines.map((r) => {
    let n = r;
    if (!ok(r.start)) n = { ...n, start: '09:00' };
    if (!ok(n.end)) n = { ...n, end: plus(n.start, 30) };
    if (n !== r) fixed.push({ coll: 'routines', item: n });
    return n;
  });
  const exceptions = data.exceptions.map((e) => {
    if ((e.newStart === undefined || ok(e.newStart)) && (e.newEnd === undefined || ok(e.newEnd))) return e;
    const r = routines.find((x) => x.id === e.routineId);
    const len = lenOf(r?.start, r?.end, 30);
    const n: RoutineException = ok(e.newStart)
      ? { ...e, newEnd: plus(e.newStart!, len) }
      : { ...e, newStart: undefined, newEnd: undefined };
    fixed.push({ coll: 'exceptions', item: n });
    return n;
  });
  const tasks = data.tasks.map((t) => {
    if ((!t.windowStart || ok(t.windowStart)) && (!t.windowEnd || ok(t.windowEnd)) && Number.isFinite(t.durationMin)) return t;
    const durationMin = Number.isFinite(t.durationMin) && t.durationMin > 0 ? t.durationMin : 30;
    const windowStart = ok(t.windowStart) ? t.windowStart : '08:00';
    const windowEnd = ok(t.windowEnd) ? t.windowEnd : plus(windowStart, ok(t.windowStart) ? durationMin : 13 * 60);
    const n = { ...t, durationMin, windowStart, windowEnd };
    fixed.push({ coll: 'tasks', item: n });
    return n;
  });
  if (!fixed.length) return { data, fixed };
  return { data: { ...data, commitments, routines, exceptions, tasks }, fixed };
}
