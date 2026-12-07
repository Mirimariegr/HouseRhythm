import type { ActivityLog, HouseData, ScheduledBlock } from '../core/model';
import { logKey, makeLog } from '../core/insights';
import { fmt, nowIn } from '../core/time';
import { getState, remove, upsert } from '../store';

export function logOf(data: HouseData, b: ScheduledBlock): ActivityLog | undefined {
  const k = logKey(b);
  return data.logs.find((l) => l.id === k);
}

/** Guarda cómo fue: hecho (ahora o a la hora prevista), no se hizo o a otra hora. */
export function logBlock(data: HouseData, b: ScheduledBlock, status: ActivityLog['status'], actualStart?: string) {
  const now = nowIn(data.household.timezone);
  const actual = actualStart ?? (status === 'done' ? (now.date === b.date && now.min >= b.start - 60 && now.min <= b.end + 90 ? fmt(now.min) : fmt(b.start)) : undefined);
  upsert<ActivityLog>('logs', makeLog(data, b, status, actual, getState().meId ?? undefined));
}

export function clearLog(b: ScheduledBlock) {
  remove('logs', logKey(b));
}

export function logLabel(l: ActivityLog): string {
  if (l.status === 'skipped') return 'No se hizo';
  if (l.status === 'other_time') return `Hecho a las ${l.actualStart}`;
  return 'Hecho';
}
