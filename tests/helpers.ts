import type { BuildWeekInput } from '../src/core/planner/buildWeek';
import type { Commitment, Member, Routine, Task } from '../src/core/model';

export const H = 'h';

export function person(id: string, order: number, extra: Partial<Member> = {}): Member {
  return { id, householdId: H, name: id, kind: 'person', color: '#000', isPriority: false, canCare: true, order, ...extra };
}
export function pet(id: string, order: number, extra: Partial<Member> = {}): Member {
  return { id, householdId: H, name: id, kind: 'pet', color: '#000', isPriority: true, canCare: false, order, ...extra };
}
export function routine(id: string, memberId: string, start: string, end: string, extra: Partial<Routine> = {}): Routine {
  return { id, householdId: H, memberId, title: id, start, end, weekdays: [], needsCare: true, ...extra };
}
export function commitment(id: string, memberId: string, date: string, start: string, end: string, extra: Partial<Commitment> = {}): Commitment {
  return { id, householdId: H, memberId, title: id, date, start, end, repeatWeekly: false, travelBefore: 0, travelAfter: 0, ...extra };
}
export function task(id: string, durationMin: number, extra: Partial<Task> = {}): Task {
  return { id, householdId: H, title: id, durationMin, windowStart: '08:00', windowEnd: '21:00', done: false, ...extra };
}

/** Semana del lunes 30-11-2026. Hoy = martes 1-12-2026. */
export function input(over: Partial<BuildWeekInput>): BuildWeekInput {
  return {
    household: { id: H, name: 'Casa', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 },
    members: [],
    routines: [],
    exceptions: [],
    commitments: [],
    tasks: [],
    weekStart: '2026-11-30',
    today: '2026-12-01',
    ...over,
  };
}
