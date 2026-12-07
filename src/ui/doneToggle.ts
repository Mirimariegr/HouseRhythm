import type { HouseData, ScheduledBlock, Task } from '../core/model';
import { upsert } from '../store';
import { clearLog, logBlock } from './logs';

export function toggleTaskDone(data: HouseData, b: ScheduledBlock) {
  const t = data.tasks.find((x) => x.id === b.sourceId);
  if (!t) return;
  if (t.repeatWeekdays?.length) {
    const dates = new Set(t.doneDates ?? []);
    if (dates.has(b.date)) { dates.delete(b.date); clearLog(b); }
    else { dates.add(b.date); logBlock(data, b, 'done'); }
    upsert<Task>('tasks', { ...t, doneDates: [...dates].sort() });
  } else {
    if (t.done) clearLog(b);
    else logBlock(data, b, 'done');
    upsert<Task>('tasks', { ...t, done: !t.done });
  }
}
