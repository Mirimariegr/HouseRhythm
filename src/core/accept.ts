import type { HouseData, ScheduledBlock, Task } from './model';
import { fmt } from './time';

/**
 * Aceptar la sugerencia de una tarea: se queda ese día, a esa hora y con esa persona.
 * Las tareas que se repiten o se parten en trozos solo se marcan como aceptadas.
 */
export function acceptSuggestion(data: HouseData, b: ScheduledBlock): Task | undefined {
  const t = data.tasks.find((x) => x.id === b.sourceId);
  if (!t) return undefined;
  if (t.repeatWeekdays?.length || t.splittable) return { ...t, accepted: true };
  const doer = b.caregiverId ?? b.memberId;
  const ownerIsDoer = t.memberId === doer;
  return {
    ...t,
    accepted: true,
    date: b.date,
    weekOf: undefined,
    windowStart: fmt(b.start),
    windowEnd: fmt(b.end),
    assigneeId: ownerIsDoer ? t.assigneeId : doer,
    autoAssign: false,
  };
}
