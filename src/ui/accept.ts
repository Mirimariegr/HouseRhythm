import type { HouseData, ScheduledBlock, Task } from '../core/model';
import { acceptSuggestion } from '../core/accept';
import { upsert } from '../store';

export function acceptBlock(data: HouseData, b: ScheduledBlock) {
  const t = acceptSuggestion(data, b);
  if (t) upsert<Task>('tasks', t);
}
