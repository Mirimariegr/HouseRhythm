import type { Commitment, DateStr, HouseData, Task } from './model';
import { addDays, weekDates } from './time';

export type CopyCandidate =
  | { type: 'commitment'; item: Commitment; date: DateStr; duplicate: boolean }
  | { type: 'task'; item: Task; date?: DateStr; duplicate: boolean };

/**
 * Lo que se puede copiar de una semana a la siguiente: compromisos puntuales (trabajo, reuniones, citas)
 * y tareas puntuales. Las rutinas y lo semanal no hace falta copiarlo.
 * `duplicate` = ya existe algo igual en la semana destino (se propone desmarcado).
 */
export function copyCandidates(data: HouseData, fromWeek: DateStr): CopyCandidate[] {
  const days = new Set(weekDates(fromWeek));
  const toWeek = addDays(fromWeek, 7);
  const out: CopyCandidate[] = [];
  for (const c of data.commitments) {
    if (c.repeatWeekly || !days.has(c.date)) continue;
    const target = addDays(c.date, 7);
    const duplicate = data.commitments.some(
      (x) => x.date === target && x.memberId === c.memberId && x.title === c.title && x.start === c.start,
    );
    out.push({ type: 'commitment', item: c, date: c.date, duplicate });
  }
  for (const t of data.tasks) {
    if (t.repeatWeekdays?.length) continue;
    const inWeek = (t.date && days.has(t.date)) || (!t.date && t.weekOf === fromWeek);
    if (!inWeek) continue;
    const duplicate = data.tasks.some(
      (x) => x.title === t.title && x.memberId === t.memberId &&
        (t.date ? x.date === addDays(t.date, 7) : !x.date && x.weekOf === toWeek),
    );
    out.push({ type: 'task', item: t, date: t.date, duplicate });
  }
  return out.sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
}

/** Copias desplazadas 7 días, con ids nuevos y sin marcar como hechas. */
export function shiftCopies(selected: CopyCandidate[], newId: () => string): { commitments: Commitment[]; tasks: Task[] } {
  const commitments: Commitment[] = [];
  const tasks: Task[] = [];
  for (const c of selected) {
    if (c.type === 'commitment') {
      const { createdBy: _c, updatedBy: _u, updatedAt: _a, ...rest } = c.item;
      commitments.push({ ...rest, id: newId(), date: addDays(c.item.date, 7), skipDates: undefined, checklist: c.item.checklist?.map((i) => ({ ...i, done: false })) });
    } else {
      const { createdBy: _c, updatedBy: _u, updatedAt: _a, ...rest } = c.item;
      tasks.push({
        ...rest,
        id: newId(),
        date: c.item.date ? addDays(c.item.date, 7) : undefined,
        weekOf: c.item.date ? undefined : c.item.weekOf ? addDays(c.item.weekOf, 7) : undefined,
        done: false,
        doneDates: [],
        checklist: c.item.checklist?.map((i) => ({ ...i, done: false })),
      });
    }
  }
  return { commitments, tasks };
}
