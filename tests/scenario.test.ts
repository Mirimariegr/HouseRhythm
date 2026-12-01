import { describe, expect, it } from 'vitest';
import { buildWeek } from '../src/core/planner/buildWeek';
import type { HouseData } from '../src/core/model';
import { toMin } from '../src/core/time';
import data from '../public/examples/escenario-prueba.json';

const house = data as unknown as HouseData;
const plan = buildWeek({ ...house, weekStart: '2026-11-30', today: '2026-12-01' });

const sansaBlocks = (date: string) =>
  plan.days.find((d) => d.date === date)!.blocks.filter((b) => b.memberId === 'm-sansa' && b.sourceType === 'routine');

describe('escenario de la sección 9 (semana del 30-11 al 6-12-2026)', () => {
  it('no hay ningún conflicto en toda la semana', () => {
    const conflicts = plan.days.flatMap((d) => d.blocks.filter((b) => b.severity === 'conflict'));
    expect(conflicts).toEqual([]);
  });

  it('todos los bloques de Sansa tienen a alguien', () => {
    for (const d of plan.days) for (const b of sansaBlocks(d.date)) expect(b.caregiverId, `${d.date} ${b.title}`).toBeDefined();
  });

  it('martes por la mañana (Cristian trabaja) Miranda cubre todos los bloques de Sansa', () => {
    const morning = sansaBlocks('2026-12-01').filter((b) => b.start < toMin('16:00'));
    expect(morning.length).toBeGreaterThan(0);
    for (const b of morning) expect(b.caregiverId, b.title).toBe('m-miranda');
  });

  it('martes por la tarde, durante Toastmasters, Cristian cubre los bloques de 18:00, 19:15 y 19:30', () => {
    const byStart = new Map(sansaBlocks('2026-12-01').map((b) => [b.start, b.caregiverId]));
    expect(byStart.get(toMin('18:00'))).toBe('m-cristian');
    expect(byStart.get(toMin('19:15'))).toBe('m-cristian');
    expect(byStart.get(toMin('19:30'))).toBe('m-cristian');
  });

  it('miércoles y jueves, desde las 13:00, Miranda los cubre todos', () => {
    for (const date of ['2026-12-02', '2026-12-03']) {
      const late = sansaBlocks(date).filter((b) => b.start >= toMin('13:00'));
      expect(late.length).toBe(6);
      for (const b of late) expect(b.caregiverId, `${date} ${b.title}`).toBe('m-miranda');
    }
  });

  it('lunes y viernes, durante inglés, el bloque de las 10:30 lo hace Cristian', () => {
    for (const date of ['2026-11-30', '2026-12-04']) {
      const b = sansaBlocks(date).find((x) => x.start === toMin('10:30'))!;
      expect(b.caregiverId).toBe('m-cristian');
    }
  });

  it('el trabajo flexible de Miranda se coloca en trozos sin pisar a Sansa', () => {
    const tue = plan.days.find((d) => d.date === '2026-12-01')!.blocks;
    const work = tue.filter((b) => b.sourceId === 'k-trabajo-miranda');
    expect(work.length).toBeGreaterThan(1);
    const mirandaCare = tue.filter((b) => b.caregiverId === 'm-miranda' && b.sourceType === 'routine');
    for (const w of work) for (const c of mirandaCare) expect(w.start < c.end && c.start < w.end).toBe(false);
  });
});
