import type { HouseData, ScheduledBlock, Task } from '../core/model';
import { upsert } from '../store';

export function toggleTaskDone(data: HouseData, b: ScheduledBlock) {
  const t = data.tasks.find((x) => x.id === b.sourceId);
  if (!t) return;
  if (t.repeatWeekdays?.length) {
    const dates = new Set(t.doneDates ?? []);
    if (dates.has(b.date)) dates.delete(b.date);
    else dates.add(b.date);
    upsert<Task>('tasks', { ...t, doneDates: [...dates].sort() });
  } else {
    upsert<Task>('tasks', { ...t, done: !t.done });
  }
}
