import type { ActivityLog, HouseData, ScheduledBlock } from './model';
import { t as tx } from '../i18n';
import { addDays, fmt, toMin } from './time';

export const logId = (sourceId: string, occurrence: string) => `log-${sourceId}-${occurrence}`;

export function logKey(b: Pick<ScheduledBlock, 'sourceId' | 'occurrence' | 'date'>) {
  return logId(b.sourceId, b.occurrence ?? b.date);
}

/** Crea el registro de un bloque: hecho, no se hizo o hecho a otra hora. */
export function makeLog(data: HouseData, b: ScheduledBlock, status: ActivityLog['status'], actualStart?: string, by?: string, now = new Date().toISOString()): ActivityLog {
  return {
    id: logKey(b), householdId: data.household.id, sourceType: b.sourceType, sourceId: b.sourceId, occurrence: b.occurrence ?? b.date,
    title: b.title, memberId: b.memberId, doerId: b.caregiverId ?? b.memberId, plannedStart: fmt(b.start), plannedEnd: fmt(b.end),
    status, actualStart, at: now, by,
  };
}

export interface ActivityStat {
  sourceId: string;
  title: string;
  plannedStart: string;
  total: number;
  done: number;
  skipped: number;
  otherTime: number;
  /** Diferencia media (min) entre la hora real y la planeada, si se conoce. */
  avgShift?: number;
  avgActual?: string;
}

export interface PersonStat {
  id: string;
  name: string;
  done: number;
  skipped: number;
  /** Minutos de acompañamiento hechos (bloques de otro miembro). */
  careMinutes: number;
}

export interface Insights {
  from: string;
  to: string;
  logged: number;
  people: PersonStat[];
  activities: ActivityStat[];
  moved: { sourceId: string; title: string; count: number }[];
  highlights: string[];
}

const hm = (min: number) => {
  const h = Math.floor(Math.abs(min) / 60);
  const m = Math.round(Math.abs(min) % 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};

/** Lo que dicen los registros de las últimas semanas. */
export function computeInsights(data: HouseData, today: string, days = 28): Insights {
  const from = addDays(today, -days + 1);
  const logs = data.logs.filter((l) => l.occurrence >= from && l.occurrence <= today);

  const byAct = new Map<string, ActivityLog[]>();
  for (const l of logs) byAct.set(l.sourceId, [...(byAct.get(l.sourceId) ?? []), l]);
  const activities: ActivityStat[] = [...byAct.entries()].map(([sourceId, ls]) => {
    const shifts = ls.filter((l) => l.actualStart && l.status !== 'skipped').map((l) => toMin(l.actualStart!) - toMin(l.plannedStart));
    const avgShift = shifts.length ? shifts.reduce((a, b) => a + b, 0) / shifts.length : undefined;
    const actuals = ls.filter((l) => l.actualStart && l.status !== 'skipped').map((l) => toMin(l.actualStart!));
    return {
      sourceId, title: ls[0].title, plannedStart: ls[ls.length - 1].plannedStart, total: ls.length,
      done: ls.filter((l) => l.status === 'done').length, skipped: ls.filter((l) => l.status === 'skipped').length,
      otherTime: ls.filter((l) => l.status === 'other_time').length, avgShift,
      avgActual: actuals.length ? fmt(Math.round(actuals.reduce((a, b) => a + b, 0) / actuals.length / 5) * 5) : undefined,
    };
  }).sort((a, b) => b.skipped + b.otherTime - (a.skipped + a.otherTime) || b.total - a.total);

  const people: PersonStat[] = data.members.filter((m) => m.kind === 'person' && m.canCare).map((m) => {
    const mine = logs.filter((l) => l.doerId === m.id);
    return {
      id: m.id, name: m.name, done: mine.filter((l) => l.status !== 'skipped').length, skipped: mine.filter((l) => l.status === 'skipped').length,
      careMinutes: mine.filter((l) => l.status !== 'skipped' && l.memberId !== m.id).reduce((t, l) => t + Math.max(0, toMin(l.plannedEnd) - toMin(l.plannedStart)), 0),
    };
  });

  const moved = new Map<string, { title: string; count: number }>();
  const bump = (id: string, title: string) => moved.set(id, { title, count: (moved.get(id)?.count ?? 0) + 1 });
  for (const e of data.exceptions) {
    if (e.date < from || e.date > today) continue;
    const r = data.routines.find((x) => x.id === e.routineId);
    if (r && (e.action === 'move' || e.action === 'skip')) bump(r.id, r.title);
  }
  for (const c of data.commitments) {
    for (const m of c.moves ?? []) if (m.from >= from && m.from <= today) bump(c.id, c.title);
    for (const d of c.skipDates ?? []) if (d >= from && d <= today) bump(c.id, c.title);
  }
  const movedList = [...moved.entries()].map(([sourceId, v]) => ({ sourceId, ...v })).sort((a, b) => b.count - a.count);

  const highlights: string[] = [];
  for (const a of activities) {
    if (a.skipped >= 2 && a.skipped / a.total >= 0.4) highlights.push(tx('«{title}» de las {plannedStart} no se hizo {skipped} de {total} veces.', { title: a.title, plannedStart: a.plannedStart, skipped: a.skipped, total: a.total }));
    else if (a.avgShift !== undefined && Math.abs(a.avgShift) >= 30 && a.done + a.otherTime >= 2) {
      highlights.push(a.avgShift > 0 ? tx('«{title}» lo soléis hacer {shift} más tarde (hacia las {actual}, no a las {planned}).', { title: a.title, shift: hm(a.avgShift), actual: a.avgActual, planned: a.plannedStart }) : tx('«{title}» lo soléis hacer {shift} antes (hacia las {actual}, no a las {planned}).', { title: a.title, shift: hm(a.avgShift), actual: a.avgActual, planned: a.plannedStart }));
    }
  }
  for (const m of movedList) if (m.count >= 2) highlights.push(tx('«{title}» se ha cambiado o quitado {count} veces.', { title: m.title, count: m.count }));
  const care = people.filter((p) => p.careMinutes > 0);
  const totalCare = care.reduce((t, p) => t + p.careMinutes, 0);
  if (care.length >= 1 && totalCare >= 180) {
    const top = [...people].sort((a, b) => b.careMinutes - a.careMinutes)[0];
    const share = Math.round((top.careMinutes / totalCare) * 100);
    if (share >= 65 && people.length > 1) highlights.push(tx('{name} hace el {share} % de los acompañamientos registrados.', { name: top.name, share }));
  }
  return { from, to: today, logged: logs.length, people, activities, moved: movedList, highlights: highlights.slice(0, 8) };
}

