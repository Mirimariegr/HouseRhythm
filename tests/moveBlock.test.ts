import { describe, expect, it } from 'vitest';
import { buildWeek } from '../src/core/planner/buildWeek';
import { moveBlock } from '../src/core/moveBlock';
import type { HouseData } from '../src/core/model';
import { commitment, H, person, pet, routine, task } from './helpers';

const base = (over: Partial<HouseData>): HouseData => ({
  household: { id: H, name: 'Casa', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 },
  members: [person('mir', 0), person('cris', 1), pet('sansa', 2)], templates: [], routines: [], exceptions: [], commitments: [], tasks: [],
  notes: [], lists: [], products: [], trips: [], prices: [], logs: [], goals: [], ...over,
});
const plan = (d: HouseData) => buildWeek({ ...d, weekStart: '2026-11-30', today: '2026-11-30' });
const find = (d: HouseData, date: string, id: string) => plan(d).days.find((x) => x.date === date)!.blocks.find((b) => b.sourceId === id && b.level !== 'travel');
const apply = (d: HouseData, changes: ReturnType<typeof moveBlock>): HouseData => {
  let out = { ...d };
  for (const c of changes) {
    const list = (out[c.coll] as { id: string }[]).filter((x) => x.id !== c.item.id);
    out = { ...out, [c.coll]: [...list, c.item] };
  }
  return out;
};

describe('cambiar un solo día o todos', () => {
  const ingles = commitment('ingles', 'mir', '2026-11-30', '10:30', '11:30', { repeatWeekly: true, weekdays: [1, 5] });

  it('solo este día: el viernes pasa al jueves a las 11 y las demás semanas siguen igual', () => {
    const d = base({ commitments: [ingles] });
    const fri = find(d, '2026-12-04', 'ingles')!;
    const d2 = apply(d, moveBlock(d, fri, '2026-12-03', 11 * 60, 'one'));
    expect(find(d2, '2026-12-04', 'ingles')).toBeUndefined();
    const thu = find(d2, '2026-12-03', 'ingles')!;
    expect([thu.start, thu.end, thu.occurrence]).toEqual([660, 720, '2026-12-04']);
    expect(find(d2, '2026-11-30', 'ingles')!.start).toBe(630);
    const next = buildWeek({ ...d2, weekStart: '2026-12-07', today: '2026-11-30' }).days.find((x) => x.date === '2026-12-11')!.blocks.find((b) => b.sourceId === 'ingles');
    expect(next?.start).toBe(630);
  });

  it('todos: cambia la hora del horario fijo y el día de la semana del viernes al jueves', () => {
    const d = base({ commitments: [ingles] });
    const fri = find(d, '2026-12-04', 'ingles')!;
    const d2 = apply(d, moveBlock(d, fri, '2026-12-03', 11 * 60, 'all'));
    expect(d2.commitments[0]).toMatchObject({ start: '11:00', end: '12:00', weekdays: [1, 4] });
    expect(find(d2, '2026-11-30', 'ingles')!.start).toBe(660);
  });

  it('rutina solo este día a otro día y hora', () => {
    const d = base({ routines: [routine('paseo', 'sansa', '12:00', '12:30')] });
    const tue = find(d, '2026-12-01', 'paseo')!;
    const d2 = apply(d, moveBlock(d, tue, '2026-12-02', 13 * 60, 'one'));
    expect(find(d2, '2026-12-01', 'paseo')).toBeUndefined();
    const wedBlocks = plan(d2).days.find((x) => x.date === '2026-12-02')!.blocks.filter((b) => b.sourceId === 'paseo').map((b) => b.start).sort();
    expect(wedBlocks).toEqual([720, 780]);
  });

  it('una tarea arrastrada queda aceptada en ese hueco', () => {
    const d = base({ tasks: [task('planchar', 30, { memberId: 'mir', date: '2026-12-01' })] });
    const b = find(d, '2026-12-01', 'planchar')!;
    const d2 = apply(d, moveBlock(d, b, '2026-12-02', 17 * 60, 'one'));
    const nb = find(d2, '2026-12-02', 'planchar')!;
    expect([nb.start, nb.suggested]).toEqual([1020, false]);
  });
});
