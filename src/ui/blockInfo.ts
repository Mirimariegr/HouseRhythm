import type { CheckItem, HouseData, Note, ScheduledBlock, ShoppingList } from '../core/model';
import { awaitingAccount } from '../core/pending';

export function sourceOf(data: HouseData, b: Pick<ScheduledBlock, 'sourceType' | 'sourceId'>) {
  if (b.sourceType === 'commitment') return data.commitments.find((x) => x.id === b.sourceId);
  if (b.sourceType === 'routine') return data.routines.find((x) => x.id === b.sourceId);
  return data.tasks.find((x) => x.id === b.sourceId);
}

/** Notas de un bloque: las de ese día y las que valen siempre. */
export function notesFor(data: HouseData, b: ScheduledBlock): Note[] {
  return data.notes
    .filter((n) => n.targetType === b.sourceType && n.targetId === b.sourceId && (!n.date || n.date === b.date))
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
}

export function checklistOf(data: HouseData, b: ScheduledBlock): CheckItem[] {
  return sourceOf(data, b)?.checklist ?? [];
}

export function linkedList(data: HouseData, b: ScheduledBlock): ShoppingList | undefined {
  const src = sourceOf(data, b);
  return src?.listId ? data.lists.find((l) => l.id === src.listId) : undefined;
}

export function linkedTrip(data: HouseData, b: ScheduledBlock) {
  if (b.sourceType !== 'task') return undefined;
  const t = data.tasks.find((x) => x.id === b.sourceId);
  return t?.tripId ? data.trips.find((x) => x.id === t.tripId) : undefined;
}

export interface Badges {
  notes: number;
  openNotes: number;
  check?: [number, number];
  list?: { icon?: string; pending: number };
  /** «Pendiente de que Cristian confirme». */
  pending?: string;
}

export function badgesFor(data: HouseData, b: ScheduledBlock): Badges {
  const n = notesFor(data, b);
  const c = checklistOf(data, b);
  const l = linkedList(data, b);
  const trip = linkedTrip(data, b);
  return {
    notes: n.length,
    openNotes: n.filter((x) => !x.resolved).length,
    check: c.length ? [c.filter((x) => x.done).length, c.length] : undefined,
    list: trip
      ? { icon: '🛒', pending: trip.items.filter((i) => i.include && !i.bought).length }
      : l ? { icon: l.icon, pending: l.items.filter((i) => !i.checked).length } : undefined,
    pending: (() => {
      if (b.sourceType !== 'task') return undefined;
      const t = data.tasks.find((x) => x.id === b.sourceId);
      const m = t?.pendingFor ? data.members.find((x) => x.id === t.pendingFor) : undefined;
      return m && awaitingAccount(m) ? `Pendiente de que ${m.name} confirme` : undefined;
    })(),
  };
}
