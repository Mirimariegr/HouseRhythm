import type { Chore, ChoreFreq, DateStr, HouseData, Id, Member, Reward } from './model';
import { addDays, daysBetween, startOfWeek, weekday } from './time';
import { S, t } from '../i18n';

/** Puntos por esfuerzo: 1 = rápida, 2 = normal, 3 = pesada. */
export const EFFORT_POINTS = { 1: 10, 2: 20, 3: 30 } as const;
export const EFFORT_LABEL = { 1: t('Rápida'), 2: t('Normal'), 3: t('Pesada') } as const;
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
  const W = S.weekdaysLong.map((d) => d.slice(0, 3));
  switch (f.type) {
    case 'once': return t('Una vez');
    case 'days': return f.n === 1 ? t('Cada día') : f.n === 7 ? t('Cada semana') : f.n % 7 === 0 ? t('Cada {n} semanas', { n: f.n / 7 }) : t('Cada {n} días', { n: f.n });
    case 'months': return f.n === 1 ? t('Cada mes') : t('Cada {n} meses', { n: f.n });
    case 'weekdays': {
      if (f.days.length === 7) return t('Cada día');
      const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => f.days.includes(d));
      return order.map((d) => W[d]).join(', ').replace(/, ([^,]+)$/, ` ${t('y')} $1`);
    }
  }
}

export function dueLabel(s: { state: DueState; days: number }): string {
  if (s.state === 'finished') return t('Hecha');
  if (s.state === 'today') return t('Hoy');
  if (s.state === 'late') return s.days === -1 ? t('Desde ayer') : t('Hace {n} días', { n: -s.days });
  if (s.days === 1) return t('Mañana');
  return t('En {n} días', { n: s.days });
}

/** Quién se encarga la semana de `date`. Vacío = sin repartir (puede hacerla cualquiera). */
export function ownerOf(c: Chore, date: DateStr, weekStartsOn = 1): Id | undefined {
  if (c.owner === 'sunday') return c.weekPicks?.[startOfWeek(date, weekStartsOn)];
  return c.assigneeId;
}

/** Al terminarla: suma la vez, los puntos y, si van por turnos, pasa al siguiente. */
export const ON_TIME_BONUS = 5;

/** Puntos que da hacerla hoy: los suyos y +5 si no se ha pasado el día que tocaba. */
export function pointsToday(c: Chore, date: DateStr): { points: number; bonus: number } {
  const due = nextDue(c);
  const bonus = due && date <= due && c.freq.type !== 'once' ? ON_TIME_BONUS : 0;
  return { points: pointsFor(c) + bonus, bonus };
}

export function completeChore(c: Chore, by: Id, date: DateStr, people: Member[]): Chore {
  const { points, bonus } = pointsToday(c, date);
  const history = [...(c.history ?? []), { date, by, points, ...(bonus ? { bonus } : {}) }].slice(-120);
  let assigneeId = c.assigneeId;
  if (c.owner === 'rotate') {
    const pool = (c.candidates?.length ? c.candidates : people.map((p) => p.id)).filter((id) => people.some((p) => p.id === id));
    if (pool.length) assigneeId = pool[(pool.indexOf(by) + 1) % pool.length] ?? pool[0];
  }
  // La compra: lo marcado se ha comprado y se va; lo demás se queda para la próxima.
  const items = c.items?.filter((i) => !i.checked);
  const usual = { ...(c.usual ?? {}) };
  for (const i of c.items ?? []) if (i.checked) usual[i.name] = (usual[i.name] ?? 0) + 1;
  return { ...c, lastDone: date, history, assigneeId, ...(items ? { items, usual } : {}) };
}

/** Lo habitual que no está ya en la lista, de más a menos comprado. */
export function usualMissing(c: Chore, max = 12): string[] {
  const inList = new Set((c.items ?? []).map((i) => i.name.toLowerCase()));
  return Object.entries(c.usual ?? {}).filter(([n]) => !inList.has(n.toLowerCase())).sort((a, b) => b[1] - a[1]).slice(0, max).map(([n]) => n);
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
const LEVELS = ['Aprendiz', 'Ayudante', 'Manitas', 'Crack del hogar', 'Maestro de la casa', 'Leyenda'].map((x) => t(x));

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

// ───────── Pegatinas ─────────

export interface Badge { id: string; icon: string; label: string; hint: string; got: boolean }

function bestStreak(dates: Set<string>): number {
  let best = 0;
  for (const d of dates) {
    if (dates.has(addDays(d, -1))) continue;
    let n = 1;
    while (dates.has(addDays(d, n))) n++;
    best = Math.max(best, n);
  }
  return best;
}

/** Pegatinas de una persona: las que tiene y las que le faltan (para que se vea a qué aspirar). */
export function badgesFor(data: Pick<HouseData, 'chores' | 'rewards'>, memberId: Id): Badge[] {
  const chores = data.chores ?? [];
  const mine = chores.flatMap((c) => (c.history ?? []).filter((h) => h.by === memberId).map((h) => ({ ...h, c })));
  const n = mine.length;
  const streak = bestStreak(new Set(mine.map((h) => h.date)));
  const shop = mine.filter((h) => h.c.shopping).length;
  const onTime = mine.filter((h) => h.bonus).length;
  const heavy = mine.filter((h) => h.c.effort === 3).length;
  const redeemed = (data.rewards ?? []).some((r) => (r.redeemed ?? []).some((x) => x.by === memberId));
  const earned = mine.reduce((s, h) => s + h.points, 0);
  const B = (id: string, icon: string, label: string, hint: string, got: boolean): Badge => ({ id, icon, label: t(label), hint: t(hint), got });
  return [
    B('first', '🌱', 'Primera tarea', 'Haz tu primera tarea de casa', n >= 1),
    B('ten', '🥉', '10 tareas', 'Haz 10 tareas', n >= 10),
    B('fifty', '🥈', '50 tareas', 'Haz 50 tareas', n >= 50),
    B('hundred', '🥇', '100 tareas', 'Haz 100 tareas', n >= 100),
    B('streak3', '🔥', '3 días seguidos', 'Haz algo de casa 3 días seguidos', streak >= 3),
    B('streak7', '🌟', 'Semana redonda', 'Haz algo de casa 7 días seguidos', streak >= 7),
    B('ontime', '⏰', 'Puntual', 'Haz 10 tareas a tiempo', onTime >= 10),
    B('heavy', '💪', 'Sin miedo', 'Haz 5 tareas pesadas', heavy >= 5),
    B('shop', '🛒', 'Rey de la compra', 'Haz 5 compras', shop >= 5),
    B('reward', '🎁', 'Primer premio', 'Canjea un premio', redeemed),
    B('level3', '🏆', 'Manitas', 'Llega al nivel 3', levelFor(earned).n >= 3),
  ];
}

// ───────── Resumen de la semana ─────────

export interface WeekSummary { total: number; points: number; byMember: { id: Id; count: number; points: number }[] }

export function weekSummary(chores: Chore[], weekStart: DateStr): WeekSummary {
  const end = addDays(weekStart, 6);
  const all = chores.flatMap((c) => (c.history ?? []).filter((h) => h.date >= weekStart && h.date <= end));
  const map = new Map<Id, { id: Id; count: number; points: number }>();
  for (const h of all) {
    const m = map.get(h.by) ?? { id: h.by, count: 0, points: 0 };
    m.count++;
    m.points += h.points;
    map.set(h.by, m);
  }
  return { total: all.length, points: all.reduce((s, h) => s + h.points, 0), byMember: [...map.values()].sort((a, b) => b.count - a.count) };
}

// ───────── Solo 10 minutos ─────────

/** Una tarea corta para arrancar: lo que toca (o pronto), de la más ligera a la más pesada. */
export function quickPick(chores: Chore[], today: DateStr, isMine: (c: Chore) => boolean, skip: Set<Id> = new Set()): Chore | undefined {
  const pool = chores.filter((c) => !c.archived && !c.shopping && !skip.has(c.id) && isMine(c) && ['late', 'today', 'week'].includes(dueState(c, today).state));
  pool.sort((a, b) => a.effort - b.effort || (nextDue(a) ?? '').localeCompare(nextDue(b) ?? ''));
  return pool[0];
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
  { title: t('Fregar / poner el lavavajillas'), icon: '🍽️', freq: { type: 'days', n: 1 }, effort: 1 },
  { title: t('Sacar la basura'), icon: '🗑️', freq: { type: 'days', n: 2 }, effort: 1 },
  { title: t('Poner una lavadora'), icon: '🧺', freq: { type: 'days', n: 3 }, effort: 1 },
  { title: t('Tender y doblar la ropa'), icon: '👕', freq: { type: 'days', n: 3 }, effort: 2 },
  { title: t('Hacer la compra'), icon: '🛒', freq: { type: 'days', n: 7 }, effort: 2, shopping: true },
  { title: t('Aspirar / barrer'), icon: '🧹', freq: { type: 'days', n: 7 }, effort: 2 },
  { title: t('Fregar el suelo'), icon: '🪣', freq: { type: 'days', n: 7 }, effort: 2 },
  { title: t('Limpiar el baño'), icon: '🛁', freq: { type: 'days', n: 7 }, effort: 3 },
  { title: t('Cambiar las sábanas'), icon: '🛏️', freq: { type: 'days', n: 14 }, effort: 2 },
  { title: t('Regar las plantas'), icon: '🪴', freq: { type: 'weekdays', days: [1, 4] }, effort: 1 },
  { title: t('Limpiar la nevera'), icon: '🧊', freq: { type: 'months', n: 1 }, effort: 3 },
];

export const REWARD_IDEAS: { title: string; icon: string; cost: number }[] = [
  { title: t('Elijo la peli o la serie'), icon: '🍿', cost: 100 },
  { title: t('Me libro de una tarea'), icon: '😎', cost: 150 },
  { title: t('Elijo la cena'), icon: '🍕', cost: 200 },
  { title: t('Mañana libre para mí'), icon: '🛋️', cost: 400 },
];
