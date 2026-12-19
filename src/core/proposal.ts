import { isAway, isUnassigned, type Commitment, type HouseData, type Member, type Routine, type RoutineException, type Task } from './model';
import { t as tx } from '../i18n';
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
  /** Si viene, la propuesta CAMBIA el horario de este elemento existente (horario fijo, rutina o tarea). */
  changeId?: string | null;
  /** Con changeId: propone QUITAR ese elemento (con date: solo ese día). La persona lo confirma. */
  remove?: boolean | null;
}

export interface OrganizerReply {
  reply: string;
  question: string | null;
  blocks: ProposedBlock[];
}

/** del = borrar ese elemento (en vez de guardarlo). */
export type Converted =
  | ({ del?: boolean } & (
    | { ok: true; coll: 'commitments'; item: Commitment }
    | { ok: true; coll: 'routines'; item: Routine }
    | { ok: true; coll: 'tasks'; item: Task }
    | { ok: true; coll: 'exceptions'; item: RoutineException }))
  | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Convierte una propuesta en un elemento de la agenda, validándola.
 * Nunca modifica ni borra nada: siempre crea un elemento nuevo.
 */
export function proposalToItem(p: ProposedBlock, data: HouseData, today: string, by?: string): Converted {
  if (p.changeId && p.remove) return removeExisting(p, data);
  const members = new Map<string, Member>(data.members.map((m) => [m.id, m]));
  // Tarea nueva «sin asignar» (alguien la cogerá) o «quien esté libre» (la app la reparte).
  if (p.kind === 'task' && !p.taskId && !p.changeId && (p.memberId === 'unassigned' || p.memberId === 'auto')) {
    const title = (p.title ?? '').trim();
    const dur = p.durationMin ?? 0;
    if (!title) return { ok: false, error: tx('Falta el nombre') };
    if (!(dur > 0 && dur <= 12 * 60)) return { ok: false, error: tx('Duración no válida') };
    if (p.date && !DATE.test(p.date)) return { ok: false, error: tx('Fecha no válida') };
    const item: Task = {
      id: uid('tsk'), householdId: data.household.id, title, icon: p.icon ?? undefined, durationMin: dur,
      date: p.date ?? undefined, weekOf: p.date ? undefined : startOfWeek(today), windowStart: '08:00', windowEnd: '21:00',
      splittable: dur > 90, firstStep: p.firstStep ?? undefined, done: false, autoAssign: p.memberId === 'auto', createdBy: by,
    };
    return { ok: true, coll: 'tasks', item };
  }
  const owner = members.get(p.memberId);
  if (!owner) return { ok: false, error: tx('No conozco a ese miembro') };

  if (p.changeId) return changeExisting(p, data);

  if (p.taskId) {
    const t = data.tasks.find((x) => x.id === p.taskId);
    if (!t) return { ok: false, error: tx('Esa tarea ya no existe') };
    if (!isUnassigned(t)) return { ok: false, error: tx('Esa tarea ya está asignada') };
    if (owner.kind !== 'person' || !owner.canCare) return { ok: false, error: tx('{name} no puede encargarse de tareas', { name: owner.name }) };
    if (t.candidates?.length && !t.candidates.includes(owner.id)) return { ok: false, error: tx('{name} no está entre los responsables de esta tarea', { name: owner.name }) };
    if (p.date && !DATE.test(p.date)) return { ok: false, error: tx('Fecha no válida') };
    if (isAway(owner, p.date ?? today)) return { ok: false, error: tx('{name} está fuera ese día', { name: owner.name }) };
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
  if (!title) return { ok: false, error: tx('Falta el nombre') };
  const hid = data.household.id;
  const icon = p.icon ?? undefined;

  // «Con quién va»: un adulto que va con una mascota o un peque → el bloque es de quien necesita compañía.
  const companion = p.withId && p.withId !== 'auto' ? members.get(p.withId) : undefined;
  if (p.withId && p.withId !== 'auto' && !companion) return { ok: false, error: tx('No conozco al acompañante') };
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
    if (!(dur > 0 && dur <= 12 * 60)) return { ok: false, error: tx('Duración no válida') };
    if (p.date && !DATE.test(p.date)) return { ok: false, error: tx('Fecha no válida') };
    const doer = swap ? owner.id : companion?.canCare ? companion.id : undefined;
    // Si propone una hora concreta, se respeta: franja exacta = hora fija; más amplia = margen.
    const at = p.date && p.start && isValidTime(p.start) ? toMin(p.start) : undefined;
    const until = at !== undefined && p.end && isValidTime(p.end) && toMin(p.end) > at ? toMin(p.end) : undefined;
    const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const win = at !== undefined ? { windowStart: hm(at), windowEnd: hm(Math.min(24 * 60 - 1, Math.max(until ?? 0, at + dur))) } : { windowStart: '08:00', windowEnd: '21:00' };
    const pinned = at !== undefined && (until === undefined || until - at <= dur);
    const item: Task = {
      id: uid('tsk'), householdId: hid, title, icon, memberId: care.memberId, assigneeId: doer,
      durationMin: dur, date: p.date ?? undefined, weekOf: p.date ? undefined : startOfWeek(today),
      ...win, splittable: !pinned && dur > 90, accepted: pinned || undefined, firstStep: p.firstStep ?? undefined,
      done: false, createdBy: by,
    };
    return { ok: true, coll: 'tasks', item };
  }

  if (!p.start || !p.end || !isValidTime(p.start) || !isValidTime(p.end)) return { ok: false, error: tx('Horas no válidas') };

  if (p.kind === 'routine') {
    if (toMin(p.end) <= toMin(p.start)) return { ok: false, error: tx('La rutina termina antes de empezar') };
    const weekdays = (p.weekdays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    const item: Routine = {
      id: uid('rut'), householdId: hid, memberId: care.memberId, title, icon, start: p.start, end: p.end,
      weekdays: [...new Set(weekdays)].sort(), needsCare: care.needsCare, preferredCaregiverId: care.caregiverId,
      caregiverFixed: care.caregiverFixed, createdBy: by,
    };
    return { ok: true, coll: 'routines', item };
  }

  if (!p.date || !DATE.test(p.date)) return { ok: false, error: tx('Falta el día') };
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

const validWeekdays = (w?: number[]) => [...new Set((w ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();

/** Cambio de horario de algo que ya existe (nunca borra; la persona lo confirma). */
function changeExisting(p: ProposedBlock, data: HouseData): Converted {
  const times = !!p.start && !!p.end;
  if (times && (!isValidTime(p.start!) || !isValidTime(p.end!) || toMin(p.end!) <= toMin(p.start!))) return { ok: false, error: tx('Horas no válidas') };
  if (p.date && !DATE.test(p.date)) return { ok: false, error: tx('Fecha no válida') };
  const c = data.commitments.find((x) => x.id === p.changeId);
  if (c) {
    const wd = validWeekdays(p.weekdays);
    return { ok: true, coll: 'commitments', item: { ...c, start: times ? p.start! : c.start, end: times ? p.end! : c.end, weekdays: c.repeatWeekly && wd.length ? wd : c.weekdays, date: !c.repeatWeekly && p.date ? p.date : c.date } };
  }
  const r = data.routines.find((x) => x.id === p.changeId);
  // Rutina con fecha: cambio SOLO ese día (otra hora y/o quién acompaña), p. ej. para cubrir una ausencia.
  if (r && p.date) {
    const who = p.withId && p.withId !== 'auto' ? data.members.find((m) => m.id === p.withId) : undefined;
    if (p.withId && p.withId !== 'auto' && (!who || !who.canCare)) return { ok: false, error: tx('Esa persona no puede acompañar') };
    if (who && isAway(who, p.date)) return { ok: false, error: tx('{name} está fuera ese día', { name: who.name }) };
    const prev = data.exceptions.find((e) => e.routineId === r.id && e.date === p.date);
    const moved = times && (p.start !== r.start || p.end !== r.end);
    if (!moved && !who) return { ok: false, error: tx('No cambia nada') };
    const item: RoutineException = {
      id: prev?.id ?? uid('exc'), householdId: data.household.id, routineId: r.id, date: p.date,
      action: moved ? 'move' : 'reassign',
      newStart: moved ? p.start! : undefined, newEnd: moved ? p.end! : undefined,
      caregiverId: who?.id,
    };
    return { ok: true, coll: 'exceptions', item };
  }
  if (r) {
    const wd = validWeekdays(p.weekdays);
    return { ok: true, coll: 'routines', item: { ...r, start: times ? p.start! : r.start, end: times ? p.end! : r.end, weekdays: wd.length ? wd : r.weekdays } };
  }
  const t = data.tasks.find((x) => x.id === p.changeId);
  if (t) {
    return { ok: true, coll: 'tasks', item: { ...t, windowStart: times ? p.start! : t.windowStart, windowEnd: times ? p.end! : t.windowEnd, date: p.date ?? t.date, weekOf: p.date ? undefined : t.weekOf, accepted: false } };
  }
  return { ok: false, error: 'Ya no existe' };
}

/** Quitar algo que ya existe: si se repite y viene fecha, solo ese día. */
function removeExisting(p: ProposedBlock, data: HouseData): Converted {
  if (p.date && !DATE.test(p.date)) return { ok: false, error: tx('Fecha no válida') };
  const c = data.commitments.find((x) => x.id === p.changeId);
  if (c) {
    if (c.repeatWeekly && p.date) return { ok: true, coll: 'commitments', item: { ...c, skipDates: [...new Set([...(c.skipDates ?? []), p.date])].sort(), moves: c.moves?.filter((m) => m.from !== p.date) } };
    return { ok: true, del: true, coll: 'commitments', item: c };
  }
  const r = data.routines.find((x) => x.id === p.changeId);
  if (r) {
    if (p.date) {
      const prev = data.exceptions.find((e) => e.routineId === r.id && e.date === p.date);
      return { ok: true, coll: 'exceptions', item: { id: prev?.id ?? uid('exc'), householdId: data.household.id, routineId: r.id, date: p.date, action: 'skip' } };
    }
    return { ok: true, del: true, coll: 'routines', item: r };
  }
  const t = data.tasks.find((x) => x.id === p.changeId);
  if (t) return { ok: true, del: true, coll: 'tasks', item: t };
  return { ok: false, error: 'Ya no existe' };
}

/** Texto «antes → después» de un cambio propuesto. */
export function describeChange(p: ProposedBlock, data: HouseData): string | undefined {
  if (!p.changeId) return undefined;
  if (p.remove) {
    const c = data.commitments.find((x) => x.id === p.changeId);
    const r = data.routines.find((x) => x.id === p.changeId);
    const once = p.date && ((c && c.repeatWeekly) || r);
    const d = p.date ? p.date.slice(8).replace(/^0/, '') + '/' + p.date.slice(5, 7).replace(/^0/, '') : '';
    return once ? tx('quitar solo el {d}', { d }) : (c?.repeatWeekly || r) ? tx('quitar todas las semanas') : 'quitar';
  }
  const c = data.commitments.find((x) => x.id === p.changeId);
  const r = data.routines.find((x) => x.id === p.changeId);
  const t = data.tasks.find((x) => x.id === p.changeId);
  const before = c ? `${c.start}–${c.end}` : r ? `${r.start}–${r.end}` : t ? tx('franja {from}–{to}', { from: t.windowStart, to: t.windowEnd }) : '';
  const after = p.start && p.end ? (t ? tx('franja {from}–{to}', { from: p.start, to: p.end }) : `${p.start}–${p.end}`) : before;
  if (r && p.date) {
    const who = p.withId && p.withId !== 'auto' ? data.members.find((m) => m.id === p.withId)?.name : undefined;
    const d = p.date.slice(8).replace(/^0/, '') + '/' + p.date.slice(5, 7).replace(/^0/, '');
    return tx('solo el {d}', { d }) + (after !== before ? ` · ${before} → ${after}` : '') + (who ? ' · ' + tx('va {name}', { name: who }) : '');
  }
  return `${before} → ${after}`;
}

const STOP = new Set(['para', 'todo', 'toda', 'todos', 'todas', 'con', 'del', 'las', 'los', 'una', 'uno', 'incluido', 'incluida']);
const words = (s: string) => new Set(
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]/g, ' ')
    .split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)),
);

/** Tarea abierta (no repetida) que parece la misma que una propuesta nueva: «Comprar para la cena» ≈ «Comprar todo para la cena (hummus)». */
export function similarTask(data: HouseData, title: string, today: string): Task | undefined {
  const a = words(title);
  if (a.size === 0) return undefined;
  let best: { t: Task; score: number } | undefined;
  for (const t of data.tasks) {
    if (t.done || t.repeatWeekdays?.length) continue;
    if (t.date && t.date < today) continue;
    const b = words(t.title);
    if (b.size === 0) continue;
    const common = [...a].filter((w) => b.has(w)).length;
    const score = common / Math.min(a.size, b.size);
    if (score >= 0.75 && common >= 2 && (!best || score > best.score)) best = { t, score };
  }
  return best?.t;
}
