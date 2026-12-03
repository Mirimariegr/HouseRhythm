/**
 * Modelo de datos de HouseRhythm.
 * Horas en formato "HH:MM" (hora local de la casa). Fechas "YYYY-MM-DD".
 * Días de la semana: 0 = domingo … 6 = sábado (convención de JavaScript).
 */

export type Time = string;
export type DateStr = string;
export type Id = string;

export interface Household {
  id: Id;
  name: string;
  timezone: string; // por defecto Europe/Oslo
  weekStartsOn: number; // 1 = lunes
  /** Minutos de margen que se dejan libres alrededor de las tareas flexibles (TDAH: transiciones). */
  bufferMin: number;
}

export type MemberKind = 'person' | 'pet';

export interface Member {
  id: Id;
  householdId: Id;
  name: string;
  kind: MemberKind;
  color: string; // #rrggbb
  /** Emoji ("🐶") o imagen como data URL. */
  avatar?: string;
  isPriority: boolean;
  /** Solo personas: puede acompañar a otros miembros (mascotas, niños…). */
  canCare: boolean;
  userId?: string;
  order: number;
  /** Inactivo: no se le asigna nada hasta que se reactive. */
  inactive?: boolean;
  /** Viajes o ausencias con fechas (incluidas). */
  absences?: Absence[];
}

export interface Absence {
  id: Id;
  from: DateStr;
  to: DateStr;
  note?: string;
}

/** ¿Está fuera (inactivo o de viaje) ese día? */
export function isAway(m: Pick<Member, 'inactive' | 'absences'> | undefined, date: DateStr): boolean {
  if (!m) return false;
  if (m.inactive) return true;
  return (m.absences ?? []).some((a) => a.from <= date && date <= a.to);
}

/** Tarea de la casa sin dueño ni responsable: espera a que alguien la asigne. */
export function isUnassigned(t: Pick<Task, 'memberId' | 'assigneeId'>): boolean {
  return !t.memberId && !t.assigneeId;
}

export type TemplateKind = 'commitment' | 'routine' | 'task';
export type Category = 'trabajo' | 'salud' | 'mascotas' | 'casa' | 'estudios' | 'ocio' | 'otros';

/** Punto de una lista dentro de una actividad («llevar la cartilla»). */
export interface CheckItem {
  id: Id;
  text: string;
  done: boolean;
}

/** Quién creó y quién cambió por última vez (ids de miembro). */
export interface Authored {
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
}

/** Biblioteca de actividades: predefinidas (builtin) y las que crea la familia. */
export interface Template {
  id: Id;
  householdId: Id;
  kind: TemplateKind;
  category?: Category;
  name: string; // «Trabajo mañana»
  displayTitle: string; // «Trabajo»
  icon?: string;
  start?: Time;
  end?: Time;
  durationMin?: number;
  /** Si es nulo vale para cualquiera. */
  memberId?: Id;
  aliases: string[];
  travelBefore: number;
  travelAfter: number;
  needsCare: boolean;
  builtin?: boolean;
}

export interface Routine extends Authored {
  id: Id;
  householdId: Id;
  memberId: Id;
  title: string;
  icon?: string;
  start: Time;
  end: Time;
  /** Vacía = todos los días. */
  weekdays: number[];
  needsCare: boolean;
  preferredCaregiverId?: Id;
  /** true = tiene que ser esa persona (si no puede, se avisa); false = si no puede, otra libre. */
  caregiverFixed?: boolean;
  /** Lista vinculada (la compra, farmacia…). */
  listId?: Id;
  validFrom?: DateStr;
  validTo?: DateStr;
  checklist?: CheckItem[];
}

export type ExceptionAction = 'skip' | 'move' | 'reassign';

export interface RoutineException {
  id: Id;
  householdId: Id;
  routineId: Id;
  date: DateStr;
  action: ExceptionAction;
  newStart?: Time;
  newEnd?: Time;
  caregiverId?: Id;
}

export interface Commitment extends Authored {
  id: Id;
  householdId: Id;
  memberId: Id;
  title: string;
  icon?: string;
  date: DateStr;
  start: Time;
  end: Time;
  repeatWeekly: boolean;
  /** Última fecha en que se repite (incluida). */
  endDate?: DateStr;
  /** Fechas concretas en que no se hace (para compromisos semanales). */
  skipDates?: DateStr[];
  templateId?: Id;
  travelBefore: number;
  travelAfter: number;
  /** El miembro necesita que alguien esté con él (p. ej. veterinario de la perra). */
  needsCare?: boolean;
  /** Con quién va / responsable elegido. */
  caregiverId?: Id;
  /** true = tiene que ser esa persona (si no puede, se avisa); false = si no puede, otra libre. */
  caregiverFixed?: boolean;
  checklist?: CheckItem[];
  /** Lista vinculada (la compra, farmacia…). */
  listId?: Id;
}

export interface Task extends Authored {
  id: Id;
  householdId: Id;
  title: string;
  icon?: string;
  /** De quién es la tarea (puede ser una mascota: «bañar a Sansa»). */
  memberId?: Id;
  /** Quién la hace. Si falta: el propio miembro si es persona; si no, quien tenga menos carga. */
  assigneeId?: Id;
  durationMin: number;
  date?: DateStr;
  /** Lunes de la semana para tareas sin fecha. */
  weekOf?: DateStr;
  /** Se repite cada semana estos días (p. ej. «6 h de trabajo de lunes a viernes»). */
  repeatWeekdays?: number[];
  windowStart: Time;
  windowEnd: Time;
  /** Se puede partir en trozos (TDAH: bloques cortos). */
  splittable?: boolean;
  minChunkMin?: number;
  maxChunkMin?: number;
  /** TDAH: la acción más pequeña para empezar. */
  firstStep?: string;
  done: boolean;
  doneDates?: DateStr[];
  checklist?: CheckItem[];
  /** Lista de la compra (u otra) vinculada a la tarea. */
  listId?: Id;
}

export type NoteTarget = 'commitment' | 'routine' | 'task';

/** Nota sobre una actividad: «pregunta al veterinario por la vacuna». */
export interface Note {
  id: Id;
  householdId: Id;
  targetType: NoteTarget;
  targetId: Id;
  /** Día concreto (rutinas y repeticiones). Vacío = vale siempre. */
  date?: DateStr;
  authorId?: Id;
  text: string;
  createdAt: string;
  resolved: boolean;
}

export interface ListItem {
  id: Id;
  name: string;
  category: string;
  qty?: string;
  checked: boolean;
  addedBy?: Id;
}

/** Lista compartida: la compra del súper, farmacia… */
export interface ShoppingList {
  id: Id;
  householdId: Id;
  name: string;
  icon?: string;
  items: ListItem[];
  order: number;
}

/** Producto habitual del catálogo de la casa. */
export interface Product {
  id: Id;
  householdId: Id;
  name: string;
  category: string;
}

export type Level = 'fixed' | 'priorityRoutine' | 'routine' | 'flexible' | 'travel';
export type SourceType = 'commitment' | 'routine' | 'task';

export interface ScheduledBlock {
  id: string;
  date: DateStr;
  start: number; // minutos desde medianoche
  end: number;
  title: string;
  icon?: string;
  level: Level;
  /** El miembro al que pertenece el bloque. */
  memberId: Id;
  /** La persona que acompaña o hace la tarea por el miembro. */
  caregiverId?: Id;
  needsCare: boolean;
  /** conflict = rojo (nadie libre, solape de fijos). warning = ámbar (choque de rutina). */
  severity?: 'conflict' | 'warning';
  warning?: string;
  sourceType: SourceType;
  sourceId: Id;
  done?: boolean;
}

export interface DayPlan {
  date: DateStr;
  blocks: ScheduledBlock[];
  hasConflict: boolean;
}

export interface UnplacedTask {
  task: Task;
  date?: DateStr;
  remainingMin: number;
}

export interface WeekPlan {
  weekStart: DateStr;
  days: DayPlan[];
  unplacedTasks: UnplacedTask[];
  /** Tareas sin asignar de esta semana (no se colocan hasta que alguien las asigne). */
  pendingTasks: Task[];
}

export interface HouseData {
  household: Household;
  members: Member[];
  templates: Template[];
  routines: Routine[];
  exceptions: RoutineException[];
  commitments: Commitment[];
  tasks: Task[];
  notes: Note[];
  lists: ShoppingList[];
  products: Product[];
}

export type CollectionName =
  | 'members' | 'templates' | 'routines' | 'exceptions' | 'commitments' | 'tasks'
  | 'notes' | 'lists' | 'products';
