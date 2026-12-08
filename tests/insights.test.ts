import { describe, expect, it } from 'vitest';
import { computeInsights } from '../src/core/insights';
import type { ActivityLog, HouseData } from '../src/core/model';
import { H, person, pet } from './helpers';

const log = (i: number, over: Partial<ActivityLog>): ActivityLog => ({
  id: `l${i}`, householdId: H, sourceType: 'routine', sourceId: 'paseo', occurrence: `2026-12-0${i}`, title: 'Paseo',
  memberId: 'sansa', doerId: 'mir', plannedStart: '12:00', plannedEnd: '12:30', status: 'done', at: '', ...over,
});
const data = (logs: ActivityLog[]): HouseData => ({
  household: { id: H, name: 'Casa', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 },
  members: [person('mir', 0), person('cris', 1), pet('sansa', 2)], templates: [], routines: [], exceptions: [], commitments: [], tasks: [],
  notes: [], lists: [], products: [], trips: [], prices: [], logs, goals: [],
});

describe('cómo va', () => {
  it('detecta lo que se salta, lo que se hace a otra hora y el reparto', () => {
    const logs = [
      log(1, { status: 'skipped' }), log(2, { status: 'skipped' }), log(3, {}), log(4, { status: 'skipped' }), log(5, {}),
      log(1, { id: 'p1', sourceType: 'task', sourceId: 'planchar', title: 'Planchar', memberId: 'mir', plannedStart: '10:00', plannedEnd: '10:30', status: 'other_time', actualStart: '20:00' }),
      log(2, { id: 'p2', sourceType: 'task', sourceId: 'planchar', title: 'Planchar', memberId: 'mir', plannedStart: '10:00', plannedEnd: '10:30', status: 'other_time', actualStart: '20:30' }),
      ...[1, 2, 3, 4, 5, 6, 7].map((d) => log(d, { id: `c${d}`, sourceId: 'largo', title: 'Paseo largo', plannedStart: '16:00', plannedEnd: '17:00' })),
    ];
    const ins = computeInsights(data(logs), '2026-12-07');
    expect(ins.highlights).toContain('«Paseo» de las 12:00 no se hizo 3 de 5 veces.');
    expect(ins.highlights.some((h) => h.startsWith('«Planchar» lo soléis hacer 10 h 15 min más tarde'))).toBe(true);
    expect(ins.highlights.some((h) => h.startsWith('mir hace el 100 %'))).toBe(true);
    expect(ins.people.find((p) => p.id === 'mir')!.careMinutes).toBe(30 * 2 + 60 * 7);
  });
});
