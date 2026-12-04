import { isAway, isUnassigned, type Commitment, type HouseData, type Member, type Routine, type Task } from './model';
import { uid } from './ids';
import { isValidTime, startOfWeek, toMin } from './time';

/** Bloque propuesto por el organizador (lo que devuelve la Edge Function). */
export interface ProposedBlock {
  kind: 'commitment' | 'routine' | 'task';
  memberId: string;
  title: string;
  icon: string | null;
  date: string | null;
  start: string | null;
  end: string | null;
  weekdays: number[];
  repeatWeekly: boolean;
  durationMin: number | null;
  /** Con quién va: id de miembro, "auto" (quien esté libre) o null. */
  withId: string | null;
  travelBefore: number;
  travelAfter: number;
  firstStep: string | null;
  reason: string;
  /** Si viene, la propuesta ASIGNA esta tarea pendiente (sin asignar) a memberId en vez de crear una nueva. */
  taskId?: string | null;
}

export interface OrganizerReply {
  reply: string;
  question: string | null;
  blocks: ProposedBlock[];
}

export type Converted =
  | { ok: true; coll: 'commitments'; item: Commitment }
  | { ok: true; coll: 'routines'; item: Routine }
  | { ok: true; coll: 'tasks'; item: Task }
  | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Convierte una propuesta en un elemento de la agenda, validándola.
 * Nunca modifica ni borra nada: siempre crea un elemento nuevo.
 */
export function proposalToItem(p: ProposedBlock, data: HouseData, today: string, by?: string): Converted {
  const members = new Map<string, Member>(data.members.map((m) => [m.id, m]));
  const owner = members.get(p.memberId);
  if (!owner) return { ok: false, error: 'No conozco a ese miembro' };

  if (p.taskId) {
    const t = data.tasks.find((x) => x.id === p.taskId);
    if (!t) return { ok: false, error: 'Esa tarea ya no existe' };
    if (!isUnassigned(t)) return { ok: false, error: 'Esa tarea ya está asignada' };
    if (owner.kind !== 'person' || !owner.canCare) return { ok: false, error: `${owner.name} no puede encargarse de tareas` };
    if (t.candidates?.length && !t.candidates.includes(owner.id)) return { ok: false, error: `${owner.name} no está entre los responsables de esta tarea` };
    if (p.date && !DATE.test(p.date)) return { ok: false, error: 'Fecha no válida' };
    if (isAway(owner, p.date ?? today)) return { ok: false, error: `${owner.name} está fuera ese día` };
    const hasWindow = !!p.start && !!p.end && isValidTime(p.start) && isValidTime(p.end) && toMin(p.end) > toMin(p.start);
    const item: Task = {
      ...t,
      assigneeId: owner.id,
      date: p.date ?? t.date,
      weekOf: p.date ? undefined : t.weekOf,
      windowStart: hasWindow ? p.start! : t.windowStart,
      windowEnd: hasWindow ? p.end! : t.windowEnd,
      updatedBy: by,
    };
    return { ok: true, coll: 'tasks', item };
  }
  const title = (p.title ?? '').trim();
  if (!title) return { ok: false, error: 'Falta el nombre' };
  const hid = data.household.id;
  const icon = p.icon ?? undefined;

  // «Con quién va»: un adulto que va con una mascota o un peque → el bloque es de quien necesita compañía.
  const companion = p.withId && p.withId !== 'auto' ? members.get(p.withId) : undefined;
  if (p.withId && p.withId !== 'auto' && !companion) return { ok: false, error: 'No conozco al acompañante' };
  const needsCompany = !owner.canCare;
  const swap = owner.canCare && !!companion && !companion.canCare;
  const care = {
    memberId: swap ? companion!.id : owner.id,
    needsCare: !!p.withId || needsCompany,
    caregiverId: swap ? owner.id : companion?.canCare ? companion.id : undefined,
    caregiverFixed: swap,
  };

  if (p.kind === 'task') {
    const dur = p.durationMin ?? 0;
    if (!(dur > 0 && dur <= 12 * 60)) return { ok: false, error: 'Duración no válida' };
    if (p.date && !DATE.test(p.date)) return { ok: false, error: 'Fecha no válida' };
    const doer = swap ? owner.id : companion?.canCare ? companion.id : undefined;
    const item: Task = {
      id: uid('tsk'), householdId: hid, title, icon, memberId: care.memberId, assigneeId: doer,
      durationMin: dur, date: p.date ?? undefined, weekOf: p.date ? undefined : startOfWeek(today),
      windowStart: '08:00', windowEnd: '21:00', splittable: dur > 90, firstStep: p.firstStep ?? undefined,
      done: false, createdBy: by,
    };
    return { ok: true, coll: 'tasks', item };
  }

  if (!p.start || !p.end || !isValidTime(p.start) || !isValidTime(p.end)) return { ok: false, error: 'Horas no válidas' };

  if (p.kind === 'routine') {
    if (toMin(p.end) <= toMin(p.start)) return { ok: false, error: 'La rutina termina antes de empezar' };
    const weekdays = (p.weekdays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    const item: Routine = {
      id: uid('rut'), householdId: hid, memberId: care.memberId, title, icon, start: p.start, end: p.end,
      weekdays: [...new Set(weekdays)].sort(), needsCare: care.needsCare, preferredCaregiverId: care.caregiverId,
      caregiverFixed: care.caregiverFixed, createdBy: by,
    };
    return { ok: true, coll: 'routines', item };
  }

  if (!p.date || !DATE.test(p.date)) return { ok: false, error: 'Falta el día' };
  const item: Commitment = {
    id: uid('cmt'), householdId: hid, memberId: care.memberId, title, icon, date: p.date, start: p.start, end: p.end,
    repeatWeekly: !!p.repeatWeekly,
    weekdays: p.repeatWeekly && p.weekdays?.length ? [...new Set(p.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : undefined,
    travelBefore: Math.max(0, p.travelBefore | 0), travelAfter: Math.max(0, p.travelAfter | 0),
    needsCare: care.needsCare, caregiverId: care.caregiverId, caregiverFixed: care.caregiverFixed || !!companion?.canCare,
    createdBy: by,
  };
  return { ok: true, coll: 'commitments', item };
}
