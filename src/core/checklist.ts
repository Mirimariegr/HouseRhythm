import type { CheckItem, ChecklistMode, Commitment, DateStr, Routine, Task } from './model';

type Source = Commitment | Routine | Task;

/** ¿El plan se repite (y por tanto la lista necesita saber qué pasa de una vez a otra)? */
export function repeats(src: Source): boolean {
  if ('weekdays' in src && 'needsCare' in src && !('repeatWeekly' in src)) return true; // rutina
  if ('repeatWeekly' in src) return !!src.repeatWeekly;
  return !!(src as Task).repeatWeekdays?.length;
}

export function modeOf(src: Source): ChecklistMode | 'once' {
  return repeats(src) ? src.checklistMode ?? 'reset' : 'once';
}

export interface ShownItem { item: CheckItem; done: boolean; /** Viene de una vez anterior (pendiente arrastrado). */ carried: boolean }

/** Lo que sale en la lista ese día. */
export function itemsFor(src: Source, date: DateStr): ShownItem[] {
  const mode = modeOf(src);
  return (src.checklist ?? []).flatMap((item) => {
    if (mode === 'once') return [{ item, done: item.done, carried: false }];
    if (mode === 'reset') return [{ item, done: !!item.doneOn?.includes(date), carried: false }];
    if (item.addedOn && item.addedOn > date) return [];
    if (item.doneAt && item.doneAt < date) return [];
    return [{ item, done: item.doneAt === date, carried: !!item.addedOn && item.addedOn < date }];
  });
}

export function progressFor(src: Source, date: DateStr): [number, number] | undefined {
  const shown = itemsFor(src, date);
  return shown.length ? [shown.filter((s) => s.done).length, shown.length] : undefined;
}

/** Marca o desmarca un punto ese día. */
export function toggleItem(src: Source, id: string, date: DateStr): CheckItem[] {
  const mode = modeOf(src);
  return (src.checklist ?? []).map((it) => {
    if (it.id !== id) return it;
    if (mode === 'once') return { ...it, done: !it.done };
    if (mode === 'reset') {
      const on = it.doneOn ?? [];
      return { ...it, doneOn: on.includes(date) ? on.filter((d) => d !== date) : [...on, date].slice(-60) };
    }
    return it.doneAt === date ? { ...it, doneAt: undefined } : { ...it, doneAt: date };
  });
}

/** Añadir un punto desde un día concreto: en «arrastrar», sale desde ese día; si no, siempre. */
export function newItem(src: Source, id: string, text: string, date?: DateStr): CheckItem {
  return modeOf(src) === 'carry' && date ? { id, text, done: false, addedOn: date } : { id, text, done: false };
}
