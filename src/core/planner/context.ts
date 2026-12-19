import { isAway, type DateStr, type Id, type Member, type ScheduledBlock } from '../model';
import { t } from '../../i18n';
import type { Interval } from '../intervals';

/** Estado de trabajo del planificador para un día. */
export interface DayCtx {
  date: DateStr;
  blocks: ScheduledBlock[];
  /** Personas: tiempo ocupado. Mascotas: sus propios bloques. */
  busy: Map<Id, Interval[]>;
  /** Minutos ocupados de cada persona ese día (para elegir acompañante). */
  load: Map<Id, number>;
}

export interface PlanCtx {
  members: Map<Id, Member>;
  /** Personas que pueden acompañar, en el orden de la casa (desempate). */
  carers: Member[];
  people: Member[];
}

/** Personas que pueden acompañar ese día (no inactivas ni de viaje). */
export function carersOn(plan: PlanCtx, date: DateStr): Member[] {
  return plan.carers.filter((c) => !isAway(c, date));
}

export function newDay(date: DateStr): DayCtx {
  return { date, blocks: [], busy: new Map(), load: new Map() };
}

export function busyOf(day: DayCtx, id: Id): Interval[] {
  let list = day.busy.get(id);
  if (!list) {
    list = [];
    day.busy.set(id, list);
  }
  return list;
}

export function occupy(day: DayCtx, plan: PlanCtx, id: Id, start: number, end: number, label: string, soft = false) {
  busyOf(day, id).push({ start, end, label, soft: soft || undefined });
  if (plan.members.get(id)?.kind === 'person') {
    day.load.set(id, (day.load.get(id) ?? 0) + (end - start));
  }
}

export function memberName(plan: PlanCtx, id: Id | undefined): string {
  return (id && plan.members.get(id)?.name) || t('¿?');
}
