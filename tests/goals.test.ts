import { describe, expect, it } from 'vitest';
import { goalProgress } from '../src/core/goals';
import type { ActivityLog, Goal } from '../src/core/model';

const log = (title: string, occurrence: string, start: string, end: string): ActivityLog => ({
  id: title + occurrence, householdId: 'h', sourceType: 'commitment', sourceId: 'c', occurrence, title, memberId: 'mir',
  plannedStart: start, plannedEnd: end, status: 'done', at: '',
});

describe('objetivos semanales', () => {
  it('suma horas registradas y de la agenda que encajan por título', () => {
    const g: Goal = { id: 'g', householdId: 'h', title: 'Reliotek', unit: 'hours', target: 8, entries: [{ id: 'e', date: '2026-12-08', minutes: 90 }] };
    const p = goalProgress(g, { logs: [log('Reliotek', '2026-12-09', '09:00', '12:00'), log('Reliotek', '2026-12-20', '09:00', '12:00'), log('Médico', '2026-12-09', '10:00', '11:00')] }, '2026-12-07');
    expect(p.done).toBe(4.5);
    expect(p.left).toBe(3.5);
  });
  it('cuenta veces por variante', () => {
    const g: Goal = { id: 'g', householdId: 'h', title: 'Deporte', unit: 'times', target: 6, variants: ['Correr', 'Gym'],
      entries: [{ id: '1', date: '2026-12-07', variant: 'Correr' }, { id: '2', date: '2026-12-08', variant: 'Gym' }] };
    const p = goalProgress(g, { logs: [log('Gym con Cris', '2026-12-10', '18:00', '19:00')] }, '2026-12-07');
    expect(p.done).toBe(3);
    expect(p.byVariant).toEqual({ Correr: 1, Gym: 2 });
  });
});
