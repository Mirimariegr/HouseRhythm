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
  /** Avisos en el móvil: minutos antes de cada bloque (sin definir = 5; 0 = sin avisos de bloques). */
  reminderMin?: number;
  /** Aviso del domingo para organizar la semana (sin definir = sí). */
  weeklyReminder?: boolean;
  /** Día (0 = domingo) y hora del aviso «Organizar la semana» (sin definir: domingo 17:00). */
  planDay?: number;
  planTime?: Time;
  /** Hora del aviso de las tareas de casa (sin definir: 09:00; vacío: sin aviso). */
  choresAt?: Time;
  /** Aviso al terminar cada bloque: «¿Cómo ha ido?» (sin definir = no). */
  askAfter?: boolean;
  /** Plan de comida (lo ve y lo puede cambiar cualquiera de la casa, para organizar el menú). */
  diet?: DietPlan;
}

/** Objetivos diarios y preferencias de comida de una persona. */
export interface DietPlan {
  kcal?: number;
  /** Gramos al día (opcionales). */
  protein?: number;
  carbs?: number;
  fat?: number;
  /** Alergias o lo que no come («sin lactosa, no le gusta el pescado»). */
  avoid?: string;
  notes?: string;
}

export interface Absence {
  id: Id;
  from: DateStr;
  to: DateStr;
  note?: string;
}

/** Texto de la ausencia de ese día («Fuera · Viaje a Oslo»), o nada si está en casa. */
export function awayLabel(m: Pick<Member, 'inactive' | 'absences'> | undefined, date: DateStr): string | undefined {
  if (!m) return undefined;
  if (m.inactive) return 'Inactivo';
  const a = (m.absences ?? []).find((x) => x.from <= date && date <= x.to);
  return a ? `Fuera${a.note ? ` · ${a.note}` : ''}` : undefined;
}

/** ¿Está fuera (inactivo o de viaje) ese día? */
export function isAway(m: Pick<Member, 'inactive' | 'absences'> | undefined, date: DateStr): boolean {
  if (!m) return false;
  if (m.inactive) return true;
  return (m.absences ?? []).some((a) => a.from <= date && date <= a.to);
}

/** Tarea de la casa sin dueño ni responsable: espera a que alguien la asigne. */
export function isUnassigned(t: Pick<Task, 'memberId' | 'assigneeId' | 'autoAssign'>): boolean {
  return !t.memberId && !t.assigneeId && !t.autoAssign;
}

export type TemplateKind = 'commitment' | 'routine' | 'task';
export type Category = 'trabajo' | 'salud' | 'mascotas' | 'casa' | 'estudios' | 'ocio' | 'otros';

/** Punto de una lista dentro de una actividad («llevar la cartilla»). */
export interface CheckItem {
  id: Id;
  text: string;
  /** Planes de una sola vez: hecho o no. */
  done: boolean;
  /** «Se reinicia cada vez»: días en que se marcó. */
  doneOn?: DateStr[];
  /** «Pendientes que se arrastran»: día en que se tachó (deja de salir después). */
  doneAt?: DateStr;
  /** «Pendientes que se arrastran»: desde qué día sale (lo añadido un día concreto). */
  addedOn?: DateStr;
}

/** Cómo se comporta la checklist de un plan que se repite. */
export type ChecklistMode = 'reset' | 'carry';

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
  checklistMode?: ChecklistMode;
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
  /** Mover a otro día (si falta, el mismo día). */
  newDate?: DateStr;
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
  /** Días que se repite (0=domingo…6). Vacío o sin definir: el mismo día de la semana que `date`. */
  weekdays?: number[];
  /** Última fecha en que se repite (incluida). */
  endDate?: DateStr;
  /** Fechas concretas en que no se hace (para compromisos semanales). */
  skipDates?: DateStr[];
  /** Cambios de un solo día: la vez del día `from` pasa al día `to` a otra hora. */
  moves?: OccurrenceMove[];
  templateId?: Id;
  travelBefore: number;
  travelAfter: number;
  /** El miembro necesita que alguien esté con él (p. ej. veterinario de la perra). */
  needsCare?: boolean;
  /** Con quién va / responsable elegido. */
  caregiverId?: Id;
  /** true = tiene que ser esa persona (si no puede, se avisa); false = si no puede, otra libre. */
  caregiverFixed?: boolean;
  /** Trabajo en casa: la app puede meter pausas cortas (p. ej. un paseo de 10 min) para acompañar. */
  interruptible?: boolean;
  /** Días (0=domingo…6) en que es interrumpible (teletrabajo). Vacío o sin definir: todos. */
  interruptibleDays?: number[];
  checklist?: CheckItem[];
  checklistMode?: ChecklistMode;
  /** Lista vinculada (la compra, farmacia…). */
  listId?: Id;
}

/** Cambio de una sola vez de algo que se repite. */
export interface OccurrenceMove {
  from: DateStr;
  to: DateStr;
  start: Time;
  end: Time;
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
  checklistMode?: ChecklistMode;
  /** Lista de la compra (u otra) vinculada a la tarea. */
  listId?: Id;
  /** Compra concreta vinculada a la tarea. */
  tripId?: Id;
  /** Sin responsable fijo: la app la da a quien esté libre (entre los candidatos). */
  autoAssign?: boolean;
  /** Quiénes pueden encargarse (vacío = cualquier adulto). */
  candidates?: Id[];
  /** Hora sugerida aceptada: se queda donde está. Sin aceptar, la propuesta de la app es una sugerencia. */
  accepted?: boolean;
  /** Asignada a un adulto que aún no ha entrado con su cuenta: queda pendiente de que la confirme. */
  pendingFor?: Id;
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

export type Unit = 'ud' | 'kg' | 'g' | 'l' | 'ml' | 'paq';

export interface ListItem {
  id: Id;
  name: string;
  category: string;
  /** Texto libre antiguo («2», «1 kg»). Se mantiene para datos anteriores. */
  qty?: string;
  /** Cantidad habitual y su unidad. */
  amount?: number;
  unit?: Unit;
  checked: boolean;
  addedBy?: Id;
  /** No se compró la última vez: se propone en la próxima compra. */
  carry?: boolean;
}

/** Lista de una tienda («la del normal», Kiwi…): los productos que soléis comprar allí. */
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
  /** Unidad en la que suele comprarse. */
  unit?: Unit;
}

/** Producto de una compra concreta. */
export interface TripItem {
  id: Id;
  name: string;
  category: string;
  amount: number;
  unit: Unit;
  /** Se compra esta vez. */
  include: boolean;
  bought: boolean;
  /** Precio pagado por la cantidad indicada (€). */
  price?: number;
  /** Viene de la compra anterior (no se compró). */
  carried?: boolean;
}

/** Una compra concreta: una lista de tienda en un día, editable solo para esa vez. */
export interface ShoppingTrip {
  id: Id;
  householdId: Id;
  /** Lista de tienda de la que sale. */
  listId: Id;
  store: string;
  date: DateStr;
  status: 'planned' | 'done';
  items: TripItem[];
  /** Tarea de la agenda vinculada («Compra en Kiwi»). */
  taskId?: Id;
  createdBy?: string;
  finishedAt?: string;
  finishedBy?: string;
}

/** Un precio pagado: producto, tienda, fecha y precio por kg / l / unidad. */
export interface PriceRecord {
  id: Id;
  householdId: Id;
  product: string;
  category: string;
  store: string;
  date: DateStr;
  /** Precio pagado (€) por amount + unit. */
  price: number;
  amount: number;
  unit: Unit;
  /** Precio por unidad base (€/kg, €/l, €/ud o €/paquete). */
  unitPrice: number;
  baseUnit: 'kg' | 'l' | 'ud' | 'paq';
  tripId?: Id;
  by?: string;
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
  /** Día al que corresponde esta vez (si se ha movido, el día original). */
  occurrence?: DateStr;
  done?: boolean;
  /** Tarea colocada por la app que aún no se ha aceptado. */
  suggested?: boolean;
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

/** Qué pasó de verdad con algo de la agenda (para ajustar horarios). */
export interface ActivityLog {
  id: Id;
  householdId: Id;
  sourceType: SourceType;
  sourceId: Id;
  /** Día al que correspondía. */
  occurrence: DateStr;
  title: string;
  /** De quién era el bloque y quién lo hizo. */
  memberId: Id;
  doerId?: Id;
  plannedStart: Time;
  plannedEnd: Time;
  status: 'done' | 'skipped' | 'other_time';
  /** Hora real (si se hizo a otra hora, o cuándo se marcó como hecho). */
  actualStart?: Time;
  at: string;
  by?: string;
}

/** Objetivo semanal flexible: «Reliotek 8 h/semana» o «Deporte 6 veces» (correr, gym…). */
export interface Goal {
  id: Id;
  householdId: Id;
  title: string;
  icon?: string;
  memberId?: Id;
  unit: 'hours' | 'times';
  /** Horas o veces por semana. */
  target: number;
  /** Variantes que cuentan para el objetivo (correr, gym, natación…). */
  variants?: string[];
  /** Cuenta también lo hecho en la agenda cuyo título contenga el del objetivo o una variante. */
  countAgenda?: boolean;
  entries: GoalEntry[];
  archived?: boolean;
}

export interface GoalEntry {
  id: Id;
  date: DateStr;
  minutes?: number;
  variant?: string;
  by?: Id;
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
  trips: ShoppingTrip[];
  prices: PriceRecord[];
  logs: ActivityLog[];
  goals: Goal[];
  /** Comida (opcional: casas creadas antes no las tienen). */
  foods?: Food[];
  recipes?: Recipe[];
  meals?: Meal[];
  /** Peso, medidas y objetivo de kcal: cada persona solo ve lo suyo. */
  body?: BodyEntry[];
  /** Tareas de casa con puntos, y premios para canjearlos. */
  chores?: Chore[];
  rewards?: Reward[];
  /** Tablas que faltan en la base de datos (hay que ejecutar una migración). */
  missing?: string[];
}

export type CollectionName =
  | 'members' | 'templates' | 'routines' | 'exceptions' | 'commitments' | 'tasks'
  | 'notes' | 'lists' | 'products' | 'trips' | 'prices' | 'logs' | 'goals'
  | 'foods' | 'recipes' | 'meals' | 'body' | 'chores' | 'rewards';

// ───────────── Casa: tareas del hogar ─────────────

/** Cada cuánto toca: cada N días, unos días de la semana, cada N meses o una sola vez. */
export type ChoreFreq =
  | { type: 'days'; n: number }
  | { type: 'weekdays'; days: number[] }
  | { type: 'months'; n: number }
  | { type: 'once' };

/** Quién se encarga: siempre la misma persona, por turnos, o se elige cada domingo. */
export type ChoreOwner = 'fixed' | 'rotate' | 'sunday';

export interface ChoreDone { date: DateStr; by: Id; points: number; /** Extra por hacerla a tiempo. */ bonus?: number }

export interface ChoreItem { id: Id; name: string; checked: boolean; by?: Id }

export interface Chore {
  id: Id;
  householdId: Id;
  title: string;
  icon?: string;
  freq: ChoreFreq;
  owner: ChoreOwner;
  /** Fija: quién la hace. Por turnos: a quién le toca ahora. */
  assigneeId?: Id;
  /** Por turnos / reparto: entre quiénes (vacío = todos los adultos). */
  candidates?: Id[];
  /** Reparto del domingo: lunes de la semana → quién. */
  weekPicks?: Record<DateStr, Id>;
  effort: 1 | 2 | 3;
  startDate: DateStr;
  lastDone?: DateStr;
  history: ChoreDone[];
  /** Es una compra: lleva su lista. */
  shopping?: boolean;
  items?: ChoreItem[];
  /** Lo que se suele comprar: nombre → veces comprado. */
  usual?: Record<string, number>;
  archived?: boolean;
}

export interface Reward {
  id: Id;
  householdId: Id;
  title: string;
  icon?: string;
  cost: number;
  /** Solo para esta persona (vacío = para cualquiera). */
  forMember?: Id;
  redeemed: { by: Id; date: DateStr; cost: number }[];
}

// ───────────── Comida ─────────────

export type MealSlot = 'desayuno' | 'comida' | 'merienda' | 'cena' | 'picoteo';

/** Valores nutricionales por 100 g (o 100 ml); «ud» = por unidad (un huevo, una galleta). */
export interface Nutrients {
  kcal: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

/** Alimento: de la base de la app, de Open Food Facts o creado por la familia. */
export interface Food extends Nutrients {
  id: Id;
  householdId: Id;
  name: string;
  brand?: string;
  /** Los nutrientes son por 100 g, por 100 ml o por unidad. */
  per: 'g' | 'ml' | 'ud';
  /** Ración típica (en g, ml o unidades) y su nombre («1 vaso», «1 rebanada»). */
  portion?: number;
  portionName?: string;
  barcode?: string;
  /** Sección de la compra («Fruta y verdura»). */
  category?: string;
  source?: 'base' | 'off' | 'own';
}

/** Ingrediente de una receta (para la compra y las kcal). */
export interface Ingredient {
  id: Id;
  foodId?: Id;
  name: string;
  /** Cantidad para la receta entera. */
  amount: number;
  unit: 'g' | 'ml' | 'ud';
  category?: string;
}

/** Plato que se repite: «Lentejas», «Ensalada de pasta». */
export interface Recipe {
  id: Id;
  householdId: Id;
  name: string;
  icon?: string;
  /** Raciones que salen con estas cantidades. */
  servings: number;
  ingredients: Ingredient[];
  /** Kcal por ración puestas a mano (si no hay ingredientes con datos). */
  kcalManual?: number;
  note?: string;
}

/** Algo que se come en una comida: una receta (raciones) o un alimento (cantidad). */
export interface MealItem {
  id: Id;
  recipeId?: Id;
  foodId?: Id;
  name: string;
  icon?: string;
  /** Raciones si es receta; g/ml/ud si es alimento. */
  amount: number;
  unit: 'ración' | 'g' | 'ml' | 'ud';
  /** Por persona, calculado al añadir. */
  kcal: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

/** Una comida del menú (o algo apuntado fuera del menú) de un día. */
export interface Meal {
  id: Id;
  householdId: Id;
  date: DateStr;
  slot: MealSlot;
  /** Quiénes comen esto. */
  memberIds: Id[];
  items: MealItem[];
  /** Del menú de la semana (true) o apuntado en el diario (false). */
  planned: boolean;
  /** Quién lo ha cumplido ✓ o se lo ha saltado. */
  eaten?: Record<Id, 'yes' | 'no'>;
  /** Ya pasó a la lista de la compra. */
  shopped?: boolean;
}

/** Peso y medidas (cm), u objetivo diario de kcal. Privado de cada persona. */
export interface BodyEntry {
  id: Id;
  householdId: Id;
  memberId: Id;
  kind: 'log' | 'goal';
  date: DateStr;
  weightKg?: number;
  waist?: number;
  hip?: number;
  chest?: number;
  arm?: number;
  thigh?: number;
  /** kind = goal */
  kcalTarget?: number;
  weightTarget?: number;
  note?: string;
}
