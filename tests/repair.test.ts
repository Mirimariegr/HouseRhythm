import { describe, expect, it } from 'vitest';
import { repairTimes } from '../src/core/repair';
import { moveBlock } from '../src/core/moveBlock';
import type { HouseData, ScheduledBlock } from '../src/core/model';

const base = {
  members: [], lists: [], routines: [{ id: 'r1', memberId: 'm', start: '13:00', end: '13:30' }],
  exceptions: [{ id: 'e1', routineId: 'r1', date: '2026-12-14', action: 'move', newStart: '15:00', newEnd: 'NaN:NaN' }],
  commitments: [{ id: 'c1', start: '10:00', end: 'NaN:NaN', moves: [{ from: 'a', to: 'b', start: '11:00', end: 'NaN:NaN' }] }],
  tasks: [{ id: 't1', durationMin: 20, windowStart: '09:00', windowEnd: 'NaN:NaN' }],
} as unknown as HouseData;

describe('arreglar horas estropeadas', () => {
  it('recalcula los fines rotos', () => {
    const { data, fixed } = repairTimes(base);
    expect(fixed).toHaveLength(3);
    expect(data.exceptions[0].newEnd).toBe('15:30');
    expect(data.commitments[0].end).toBe('11:00');
    expect(data.commitments[0].moves![0].end).toBe('12:00');
    expect(data.tasks[0].windowEnd).toBe('09:20');
  });
  it('no toca lo que está bien', () => {
    const { data, fixed } = repairTimes(repairTimes(base).data);
    expect(fixed).toHaveLength(0);
    expect(data.routines[0].end).toBe('13:30');
  });
  it('mover ignora un fin que no es número', () => {
    const d = { ...base, commitments: [{ id: 'c2', memberId: 'm', date: '2026-12-14', start: '10:00', end: '11:00', weekdays: [] }] } as unknown as HouseData;
    const b = { id: 'b', date: '2026-12-14', start: 600, end: 660, sourceType: 'commitment', sourceId: 'c2', memberId: 'm' } as unknown as ScheduledBlock;
    const ch = moveBlock(d, b, '2026-12-15', 720, 'one', '2026-12-15' as unknown as number);
    expect(JSON.stringify(ch)).not.toContain('NaN');
  });
});
