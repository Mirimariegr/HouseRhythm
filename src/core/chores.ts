import type { Chore, ChoreFreq, DateStr, HouseData, Id, Member, Reward } from './model';
import { addDays, daysBetween, startOfWeek, weekday } from './time';

/** Puntos por esfuerzo: 1 = rápida, 2 = normal, 3 = pesada. */
export const EFFORT_POINTS = { 1: 10, 2: 20, 3: 30 } as const;
export const EFFORT_LABEL = { 1: 'Rápida', 2: 'Normal', 3: 'Pesada' } as const;
export const pointsFor = (c: Pick<Chore, 'effort'>) => EFFORT_POINTS[c.effort] ?? 10;

function addMonths(d: DateStr, n: number): DateStr {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
}

/** Día en que vuelve a tocar. Se cuenta desde la última vez que se hizo (si se hace tarde, la siguiente también se corre). */
export function nextDue(c: Chore): DateStr | null {
  const f = c.freq;
  if (f.type === 'once') return c.lastDone ? null : c.startDate;
  if (!c.lastDone) {
    if (f.type === 'weekdays' && f.days.length) {
      let d = c.startDate;
      for (let i = 0; i < 7 && !f.days.includes(weekday(d)); i++) d = addDays(d, 1);
      return d;
    }
    return c.startDate;
  }
  if (f.type === 'days') return addDays(c.lastDone, Math.max(1, f.n));
  if (f.type === 'months') return addMonths(c.lastDone, Math.max(1, f.n));
  // Varios días a la semana: el siguiente de esos días después de la última vez.
  const days = f.days.length ? f.days : [weekday(c.lastDone)];
  let d = addDays(c.lastDone, 1);
  for (let i = 0; i < 7 && !days.includes(weekday(d)); i++) d = addDays(d, 1);
  return d;
}

export type DueState = 'late' | 'today' | 'week' | 'later' | 'finished';

export function dueState(c: Chore, today: DateStr): { state: DueState; due: DateStr | null; days: number } {
  const due = nextDue(c);
  if (!due) return { state: 'finished', due, days: 0 };
  const days = daysBetween(today, due);
  return { state: days < 0 ? 'late' : days === 0 ? 'today' : days <= 6 ? 'week' : 'later', due, days };
}

export function freqLabel(f: ChoreFreq): string {
  const W = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  switch (f.type) {
    case 'once': return 'Una vez';
    case 'days': return f.n === 1 ? 'Cada día' : f.n === 7 ? 'Cada semana' : f.n % 7 === 0 ? `Cada ${f.n / 7} semanas` : `Cada ${f.n} días`;
    case 'months': return f.n === 1 ? 'Cada mes' : `Cada ${f.n} meses`;
    case 'weekdays': {
      if (f.days.length === 7) return 'Cada día';
      const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => f.days.includes(d));
      return order.map((d) => W[d]).join(', ').replace(/, ([^,]+)$/, ' y $1');
    }
  }
}

export function dueLabel(s: { state: DueState; days: number }): string {
  if (s.state === 'finished') return 'Hecha';
  if (s.state === 'today') return 'Hoy';
  if (s.state === 'late') return s.days === -1 ? 'Desde ayer' : `Hace ${-s.days} días`;
  if (s.days === 1) return 'Mañana';
  return `En ${s.days} días`;
}

/** Quién se encarga la semana de `date`. Vacío = sin repartir (puede hacerla cualquiera). */
export function ownerOf(c: Chore, date: DateStr, weekStartsOn = 1): Id | undefined {
  if (c.owner === 'sunday') return c.weekPicks?.[startOfWeek(date, weekStartsOn)];
  return c.assigneeId;
}

/** Al terminarla: suma la vez, los puntos y, si van por turnos, pasa al siguiente. */
export function completeChore(c: Chore, by: Id, date: DateStr, people: Member[]): Chore {
  const points = pointsFor(c);
  const history = [...(c.history ?? []), { date, by, points }].slice(-120);
  let assigneeId = c.assigneeId;
  if (c.owner === 'rotate') {
    const pool = (c.candidates?.length ? c.candidates : people.map((p) => p.id)).filter((id) => people.some((p) => p.id === id));
    if (pool.length) assigneeId = pool[(pool.indexOf(by) + 1) % pool.length] ?? pool[0];
  }
  // La compra: lo marcado se ha comprado y se va; lo demás se queda para la próxima.
  const items = c.items?.filter((i) => !i.checked);
  return { ...c, lastDone: date, history, assigneeId, ...(items ? { items } : {}) };
}

export interface Score {
  earned: number;
  spent: number;
  balance: number;
  week: number;
  weekCount: number;
  streak: number;
  level: Level;
}

export interface Level { n: number; name: string; from: number; to: number }
const LEVELS = ['Aprendiz', 'Ayudante', 'Manitas', 'Crack del hogar', 'Maestro de la casa', 'Leyenda'];

/** Nivel por puntos ganados en total (gastar en premios no te baja de nivel). */
export function levelFor(earned: number): Level {
  // 0, 100, 300, 600, 1000, 1500, 2100…
  let n = 0;
  let from = 0;
  for (;;) {
    const to = from + (n + 1) * 100;
    if (earned < to) return { n: n + 1, name: LEVELS[Math.min(n, LEVELS.length - 1)], from, to };
    from = to;
    n++;
  }
}

/** Puntos de una persona: ganados con las tareas menos lo canjeado en premios. */
export function scoreFor(data: Pick<HouseData, 'chores' | 'rewards'>, memberId: Id, today: DateStr, weekStartsOn = 1): Score {
  const done = (data.chores ?? []).flatMap((c) => (c.history ?? []).filter((h) => h.by === memberId));
  const earned = done.reduce((s, h) => s + h.points, 0);
  const spent = (data.rewards ?? []).flatMap((r) => r.redeemed ?? []).filter((x) => x.by === memberId).reduce((s, x) => s + x.cost, 0);
  const ws = startOfWeek(today, weekStartsOn);
  const thisWeek = done.filter((h) => h.date >= ws && h.date <= today);
  // Racha: días seguidos (hasta hoy o ayer) haciendo al menos una tarea de casa.
  const days = new Set(done.map((h) => h.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(d)) { streak++; d = addDays(d, -1); }
  return { earned, spent, balance: earned - spent, week: thisWeek.reduce((s, h) => s + h.points, 0), weekCount: thisWeek.length, streak, level: levelFor(earned) };
}

/** Reparto del domingo: tareas «se elige el domingo» que tocan esa semana y aún no tienen a nadie. */
export function toDistribute(chores: Chore[], weekStart: DateStr): Chore[] {
  const end = addDays(weekStart, 6);
  return chores.filter((c) => !c.archived && c.owner === 'sunday' && !c.weekPicks?.[weekStart] && (nextDue(c) ?? '9999') <= end);
}

/** Reparto equilibrado: cada tarea a quien menos puntos lleve asignados esa semana. */
export function autoDistribute(chores: Chore[], people: Id[], weekStart: DateStr, existing: Chore[] = []): Record<Id, Id> {
  const load = new Map(people.map((p) => [p, 0]));
  for (const c of existing) {
    const who = c.owner === 'sunday' ? c.weekPicks?.[weekStart] : c.assigneeId;
    if (who && load.has(who)) load.set(who, load.get(who)! + pointsFor(c));
  }
  const out: Record<Id, Id> = {};
  for (const c of [...chores].sort((a, b) => pointsFor(b) - pointsFor(a))) {
    const pool = (c.candidates?.length ? c.candidates : people).filter((p) => load.has(p));
    if (!pool.length) continue;
    const who = pool.reduce((a, b) => (load.get(b)! < load.get(a)! ? b : a));
    out[c.id] = who;
    load.set(who, load.get(who)! + pointsFor(c));
  }
  return out;
}

export function canRedeem(r: Reward, memberId: Id, balance: number): boolean {
  return balance >= r.cost && (!r.forMember || r.forMember === memberId);
}

/** Ideas para empezar en un toque. */
export const CHORE_IDEAS: { title: string; icon: string; freq: ChoreFreq; effort: 1 | 2 | 3; shopping?: boolean }[] = [
  { title: 'Fregar / poner el lavavajillas', icon: '🍽️', freq: { type: 'days', n: 1 }, effort: 1 },
  { title: 'Sacar la basura', icon: '🗑️', freq: { type: 'days', n: 2 }, effort: 1 },
  { title: 'Poner una lavadora', icon: '🧺', freq: { type: 'days', n: 3 }, effort: 1 },
  { title: 'Tender y doblar la ropa', icon: '👕', freq: { type: 'days', n: 3 }, effort: 2 },
  { title: 'Hacer la compra', icon: '🛒', freq: { type: 'days', n: 7 }, effort: 2, shopping: true },
  { title: 'Aspirar / barrer', icon: '🧹', freq: { type: 'days', n: 7 }, effort: 2 },
  { title: 'Fregar el suelo', icon: '🪣', freq: { type: 'days', n: 7 }, effort: 2 },
  { title: 'Limpiar el baño', icon: '🛁', freq: { type: 'days', n: 7 }, effort: 3 },
  { title: 'Cambiar las sábanas', icon: '🛏️', freq: { type: 'days', n: 14 }, effort: 2 },
  { title: 'Regar las plantas', icon: '🪴', freq: { type: 'weekdays', days: [1, 4] }, effort: 1 },
  { title: 'Limpiar la nevera', icon: '🧊', freq: { type: 'months', n: 1 }, effort: 3 },
];

export const REWARD_IDEAS: { title: string; icon: string; cost: number }[] = [
  { title: 'Elijo la peli o la serie', icon: '🍿', cost: 100 },
  { title: 'Me libro de una tarea', icon: '😎', cost: 150 },
  { title: 'Elijo la cena', icon: '🍕', cost: 200 },
  { title: 'Mañana libre para mí', icon: '🛋️', cost: 400 },
];
