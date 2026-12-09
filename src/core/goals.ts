import type { DateStr, Goal, HouseData } from './model';
import { addDays, toMin } from './time';

export interface GoalProgress {
  goal: Goal;
  /** Horas (con decimales) o veces hechas esta semana. */
  done: number;
  target: number;
  pct: number;
  /** Cuántas veces por variante (correr: 3, gym: 2). */
  byVariant: Record<string, number>;
  /** Lo que falta, en el mismo unidad. */
  left: number;
}

const norm = (s: string) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** Variante del objetivo que encaja con un título («Correr por el parque» → «Correr»). */
export function matchVariant(goal: Goal, title: string): string | null | undefined {
  const t = norm(title);
  const v = goal.variants?.find((x) => x.trim() && t.includes(norm(x)));
  if (v) return v;
  if (t.includes(norm(goal.title))) return null;
  return undefined;
}

/** Progreso de un objetivo en la semana que empieza en weekStart. */
export function goalProgress(goal: Goal, data: Pick<HouseData, 'logs'>, weekStart: DateStr): GoalProgress {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = (d: DateStr) => d >= weekStart && d <= weekEnd;
  let minutes = 0;
  let times = 0;
  const byVariant: Record<string, number> = {};
  const count = (variant: string | null | undefined, min: number) => {
    minutes += min;
    times += 1;
    if (variant) byVariant[variant] = (byVariant[variant] ?? 0) + 1;
  };
  for (const e of goal.entries) if (inWeek(e.date)) count(e.variant, e.minutes ?? 0);
  if (goal.countAgenda !== false) {
    for (const l of data.logs) {
      if (l.status !== 'done' || !inWeek(l.occurrence)) continue;
      if (goal.memberId && l.memberId !== goal.memberId && l.doerId !== goal.memberId) continue;
      const v = matchVariant(goal, l.title);
      if (v === undefined) continue;
      count(v, Math.max(0, toMin(l.plannedEnd) - toMin(l.plannedStart)));
    }
  }
  const done = goal.unit === 'hours' ? Math.round((minutes / 60) * 10) / 10 : times;
  const target = Math.max(goal.target, 0);
  return { goal, done, target, pct: target ? Math.min(1, done / target) : 0, byVariant, left: Math.max(0, Math.round((target - done) * 10) / 10) };
}

export function fmtAmount(n: number, unit: Goal['unit']): string {
  const v = String(n).replace('.', ',');
  return unit === 'hours' ? `${v} h` : `${v} ${n === 1 ? 'vez' : 'veces'}`;
}

/** Racha: semanas seguidas cumplidas (la actual cuenta si ya está cumplida) y la mejor marca del último año. */
export function goalStreak(goal: Goal, data: Pick<HouseData, 'logs'>, weekStart: DateStr): { current: number; best: number } {
  const full = (ws: DateStr) => { const p = goalProgress(goal, data, ws); return p.target > 0 && p.done >= p.target; };
  let current = full(weekStart) ? 1 : 0;
  for (let ws = addDays(weekStart, -7), i = 0; i < 52 && full(ws); ws = addDays(ws, -7), i++) current++;
  let best = current;
  let run = 0;
  for (let ws = addDays(weekStart, -7 * 52), i = 0; i <= 52; ws = addDays(ws, 7), i++) {
    run = full(ws) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best };
}
