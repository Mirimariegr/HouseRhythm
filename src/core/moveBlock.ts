import type { Commitment, HouseData, Routine, RoutineException, ScheduledBlock, Task } from './model';
import { t as tx } from '../i18n';
import { uid } from './ids';
import { daysBetween, fmt, toMin, weekday } from './time';

export type Scope = 'one' | 'all';
export type Change =
  | { coll: 'commitments'; item: Commitment }
  | { coll: 'routines'; item: Routine }
  | { coll: 'tasks'; item: Task }
  | { coll: 'exceptions'; item: RoutineException; removeId?: string };

const sourceOf = (data: HouseData, b: ScheduledBlock) =>
  b.sourceType === 'commitment' ? data.commitments.find((c) => c.id === b.sourceId)
    : b.sourceType === 'routine' ? data.routines.find((r) => r.id === b.sourceId)
      : data.tasks.find((t) => t.id === b.sourceId);

/** ¿Se repite? (entonces hay que preguntar si cambiar solo este día o todos) */
export function isRepeating(data: HouseData, b: ScheduledBlock): boolean {
  if (b.sourceType === 'routine') return true;
  if (b.sourceType === 'commitment') return !!data.commitments.find((c) => c.id === b.sourceId)?.repeatWeekly;
  return false;
}

/** Qué bloques se pueden arrastrar: lo fijo (no los trayectos), las rutinas y las tareas de una sola vez. */
export function canMove(data: HouseData, b: ScheduledBlock): boolean {
  if (b.level === 'travel') return false;
  if (b.sourceType === 'task') {
    const t = data.tasks.find((x) => x.id === b.sourceId);
    return !!t && !t.repeatWeekdays?.length && !t.splittable && !t.done;
  }
  if (b.sourceType === 'commitment') {
    const c = data.commitments.find((x) => x.id === b.sourceId);
    return !!c && toMin(c.end) > toMin(c.start); // los turnos de noche se cambian desde el formulario
  }
  return true;
}

/**
 * ¿Se puede pasar este bloque a otra persona arrastrándolo a su columna?
 * Devuelve el motivo si no se puede, o null si sí.
 */
export function handOverProblem(data: HouseData, b: ScheduledBlock, toId: string, scope: Scope = 'one'): string | null {
  const to = data.members.find((m) => m.id === toId);
  const owner = data.members.find((m) => m.id === b.memberId);
  if (!to || to.kind !== 'person') return tx('Solo se puede pasar a una persona.');
  if ((b.caregiverId ?? b.memberId) === toId) return null;
  if (b.sourceType === 'task') return null;
  const needsCare = b.sourceType === 'routine'
    ? !!data.routines.find((r) => r.id === b.sourceId)?.needsCare
    : !!data.commitments.find((c) => c.id === b.sourceId)?.needsCare;
  if (!needsCare) return tx('«{title}» es de {v1}: solo se pueden pasar tareas y acompañamientos (pasear, llevar…).', { title: b.title, v1: owner?.name ?? 'otra persona' });
  if (b.memberId === toId) return tx('{name} no puede acompañarse a sí mismo.', { name: to.name });
  if (b.sourceType === 'commitment' && scope === 'one' && data.commitments.find((c) => c.id === b.sourceId)?.repeatWeekly) {
    return tx('En una cita que se repite, quién acompaña se cambia para todas las semanas.');
  }
  return null;
}

const shift = (t: string, delta: number) => fmt(Math.min(24 * 60, Math.max(0, toMin(t) + delta)));

/**
 * Cambia un bloque a otro día y/o hora.
 * scope 'one': solo esta vez (si se repite). scope 'all': cambia el horario fijo para todas.
 */
export function moveBlock(data: HouseData, b: ScheduledBlock, toDate: string, toStart: number, scope: Scope, rawEnd?: number, toDoer?: string): Change[] {
  // Solo se acepta un fin numérico válido: un valor raro dejaría horas «NaN:NaN».
  const toEnd = typeof rawEnd === 'number' && Number.isFinite(rawEnd) && rawEnd > toStart ? rawEnd : undefined;
  const src = sourceOf(data, b);
  if (!src) return [];
  const len = (toEnd ?? toStart + (b.end - b.start)) - toStart;
  const start = fmt(toStart);
  const end = fmt(Math.min(24 * 60, toStart + len));
  const occurrence = b.occurrence ?? b.date;

  if (b.sourceType === 'task') {
    const t = src as Task;
    const doer = b.caregiverId ?? b.memberId;
    return [{ coll: 'tasks', item: { ...t, date: toDate, weekOf: undefined, windowStart: start, windowEnd: end, accepted: true, ...(toEnd !== undefined ? { durationMin: Math.max(5, len) } : {}), assigneeId: toDoer ?? (t.memberId === doer ? t.assigneeId : doer), autoAssign: false } }];
  }

  if (b.sourceType === 'commitment') {
    const c0 = src as Commitment;
    const c = toDoer && c0.needsCare ? { ...c0, caregiverId: toDoer, caregiverFixed: true } : c0;
    if (!c.repeatWeekly) {
      return [{ coll: 'commitments', item: { ...c, date: toDate, start, end } }];
    }
    if (scope === 'one') {
      const moves = (c.moves ?? []).filter((m) => m.from !== occurrence);
      const backToNormal = toDate === occurrence && start === c.start && end === c.end;
      return [{ coll: 'commitments', item: { ...c, moves: backToNormal ? moves : [...moves, { from: occurrence, to: toDate, start, end }] } }];
    }
    // Todas: nueva hora y, si cambia de día, ese día de la semana pasa a ser el nuevo.
    const dayDelta = daysBetween(occurrence, toDate);
    const delta = toStart - b.start;
    const next: Commitment = { ...c, start: shift(c.start, delta), end: shift(c.end, delta), moves: undefined };
    if (dayDelta !== 0) {
      const from = weekday(occurrence);
      const to = weekday(toDate);
      if (c.weekdays?.length) next.weekdays = [...new Set(c.weekdays.map((w) => (w === from ? to : w)))].sort();
      else next.date = toDate;
    }
    if (toEnd !== undefined) next.end = end;
    return [{ coll: 'commitments', item: next }];
  }

  const r = src as Routine;
  if (scope === 'one') {
    const old = data.exceptions.find((e) => e.routineId === r.id && e.date === occurrence);
    const same = toDate === occurrence && toStart === b.start && (toEnd === undefined || toEnd === b.end);
    const carer = toDoer && r.needsCare ? toDoer : old?.caregiverId;
    const item: RoutineException = same && carer
      ? { id: old?.id ?? uid('ex'), householdId: r.householdId, routineId: r.id, date: occurrence, action: 'reassign', caregiverId: carer }
      : { id: old?.id ?? uid('ex'), householdId: r.householdId, routineId: r.id, date: occurrence, action: 'move', newDate: toDate, newStart: start, newEnd: end, ...(carer ? { caregiverId: carer } : {}) };
    return [{ coll: 'exceptions', item }];
  }
  const dayDelta = daysBetween(occurrence, toDate);
  const delta = toStart - b.start;
  const next: Routine = { ...r, start: shift(r.start, delta), end: toEnd !== undefined ? end : shift(r.end, delta), ...(toDoer && r.needsCare ? { preferredCaregiverId: toDoer, caregiverFixed: true } : {}) };
  if (dayDelta !== 0 && r.weekdays.length) {
    const from = weekday(occurrence);
    const to = weekday(toDate);
    next.weekdays = [...new Set(r.weekdays.map((w) => (w === from ? to : w)))].sort();
  }
  return [{ coll: 'routines', item: next }];
}
