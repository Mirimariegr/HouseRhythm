import { describe, expect, it } from 'vitest';
import { copyCandidates, shiftCopies } from '../src/core/copyWeek';
import type { HouseData } from '../src/core/model';
import { commitment, H, task } from './helpers';

function house(over: Partial<HouseData>): HouseData {
  return {
    household: { id: H, name: 'Casa', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 },
    members: [], templates: [], routines: [], exceptions: [], commitments: [], tasks: [], notes: [], lists: [], products: [], trips: [], prices: [], logs: [], goals: [],
    ...over,
  };
}

describe('copiar semana', () => {
  it('propone los compromisos y tareas puntuales, no los semanales ni los recurrentes', () => {
    const data = house({
      commitments: [
        commitment('turno', 'cris', '2026-12-01', '06:00', '16:00'),
        commitment('ingles', 'mir', '2026-11-30', '10:30', '11:30', { repeatWeekly: true }),
        commitment('otra-semana', 'cris', '2026-12-08', '06:00', '16:00'),
      ],
      tasks: [
        task('cocinar', 60, { weekOf: '2026-11-30' }),
        task('vet', 30, { date: '2026-12-03' }),
        task('trabajo', 360, { repeatWeekdays: [1, 2] }),
      ],
    });
    const c = copyCandidates(data, '2026-11-30');
    expect(c.map((x) => x.item.id).sort()).toEqual(['cocinar', 'turno', 'vet']);
  });

  it('desplaza 7 días, con ids nuevos y sin hacer', () => {
    const data = house({
      commitments: [commitment('turno', 'cris', '2026-12-01', '06:00', '16:00')],
      tasks: [task('cocinar', 60, { weekOf: '2026-11-30', done: true, checklist: [{ id: 'a', text: 'x', done: true }] })],
    });
    let n = 0;
    const out = shiftCopies(copyCandidates(data, '2026-11-30'), () => `n${++n}`);
    expect(out.commitments[0]).toMatchObject({ id: 'n1', date: '2026-12-08', start: '06:00' });
    expect(out.tasks[0]).toMatchObject({ id: 'n2', weekOf: '2026-12-07', done: false });
    expect(out.tasks[0].checklist![0].done).toBe(false);
  });

  it('marca como duplicado lo que ya existe en la semana siguiente', () => {
    const data = house({
      commitments: [
        commitment('turno', 'cris', '2026-12-01', '06:00', '16:00', { title: 'Trabajo' }),
        commitment('turno2', 'cris', '2026-12-08', '06:00', '16:00', { title: 'Trabajo' }),
      ],
    });
    expect(copyCandidates(data, '2026-11-30')[0].duplicate).toBe(true);
  });
});
