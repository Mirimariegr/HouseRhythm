import { describe, expect, it } from 'vitest';
import { handOverProblem, moveBlock } from '../src/core/moveBlock';
import type { HouseData, ScheduledBlock } from '../src/core/model';

const data = {
  members: [{ id: 'miri', kind: 'person' }, { id: 'cris', kind: 'person' }, { id: 'sansa', kind: 'pet' }],
  routines: [{ id: 'r1', householdId: 'h', memberId: 'sansa', title: 'Pasear', start: '13:00', end: '13:30', weekdays: [], needsCare: true },
    { id: 'r2', householdId: 'h', memberId: 'miri', title: 'Comida', start: '14:00', end: '15:00', weekdays: [], needsCare: false }],
  exceptions: [], commitments: [], tasks: [{ id: 't1', householdId: 'h', memberId: 'miri', title: 'Lavadora', durationMin: 30 }],
} as unknown as HouseData;
const blk = (o: Partial<ScheduledBlock>) => ({ id: 'b', date: '2026-12-14', start: 780, end: 810, level: 'routine', title: 'x', ...o }) as ScheduledBlock;

describe('pasar a otra persona arrastrando', () => {
  it('un paseo de la mascota: solo este día pasa a Cristian', () => {
    const b = blk({ sourceType: 'routine', sourceId: 'r1', memberId: 'sansa', caregiverId: 'miri' });
    expect(handOverProblem(data, b, 'cris')).toBeNull();
    const [c] = moveBlock(data, b, b.date, b.start, 'one', undefined, 'cris');
    expect(c.item).toMatchObject({ action: 'reassign', caregiverId: 'cris', date: '2026-12-14' });
    const [all] = moveBlock(data, b, b.date, b.start, 'all', undefined, 'cris');
    expect(all.item).toMatchObject({ preferredCaregiverId: 'cris', caregiverFixed: true });
  });
  it('cambiando también la hora', () => {
    const b = blk({ sourceType: 'routine', sourceId: 'r1', memberId: 'sansa', caregiverId: 'miri' });
    const [c] = moveBlock(data, b, b.date, 840, 'one', undefined, 'cris');
    expect(c.item).toMatchObject({ action: 'move', newStart: '14:00', caregiverId: 'cris' });
  });
  it('una tarea se asigna', () => {
    const b = blk({ sourceType: 'task', sourceId: 't1', memberId: 'miri', level: 'task' as never });
    const [c] = moveBlock(data, b, b.date, b.start, 'one', undefined, 'cris');
    expect(c.item).toMatchObject({ assigneeId: 'cris' });
  });
  it('la rutina propia no se puede pasar', () => {
    const b = blk({ sourceType: 'routine', sourceId: 'r2', memberId: 'miri', title: 'Comida' });
    expect(handOverProblem(data, b, 'cris')).toMatch(/solo se pueden pasar/);
  });
});
