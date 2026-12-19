import { describe, expect, it } from 'vitest';
import { autoDistribute, completeChore, dueState, freqLabel, levelFor, nextDue, scoreFor, toDistribute } from '../src/core/chores';
import type { Chore, Member } from '../src/core/model';

const people = [{ id: 'miri', kind: 'person' }, { id: 'cris', kind: 'person' }] as Member[];
const ch = (o: Partial<Chore>): Chore => ({ id: 'c', householdId: 'h', title: 'Basura', freq: { type: 'days', n: 2 }, owner: 'fixed', effort: 1, startDate: '2026-12-14', history: [], ...o });

describe('cada cuánto toca', () => {
  it('cada N días cuenta desde la última vez', () => {
    expect(nextDue(ch({}))).toBe('2026-12-14');
    expect(nextDue(ch({ lastDone: '2026-12-15' }))).toBe('2026-12-17');
    expect(dueState(ch({ lastDone: '2026-12-15' }), '2026-12-19')).toMatchObject({ state: 'late', days: -2 });
  });
  it('días concretos: el siguiente de esos días', () => {
    // 2026-12-14 es lunes. Lunes y jueves.
    const c = ch({ freq: { type: 'weekdays', days: [1, 4] }, startDate: '2026-12-15' });
    expect(nextDue(c)).toBe('2026-12-17');
    expect(nextDue({ ...c, lastDone: '2026-12-17' })).toBe('2026-12-21');
    expect(freqLabel(c.freq)).toBe('lun y jue');
  });
  it('cada mes, sin pasarse de fin de mes', () => {
    expect(nextDue(ch({ freq: { type: 'months', n: 1 }, lastDone: '2027-01-31' }))).toBe('2027-02-28');
  });
  it('una vez: al hacerla, se acaba', () => {
    expect(dueState(ch({ freq: { type: 'once' }, lastDone: '2026-12-14' }), '2026-12-15').state).toBe('finished');
  });
});

describe('quién y puntos', () => {
  it('por turnos pasa a la siguiente persona', () => {
    const c = completeChore(ch({ owner: 'rotate', assigneeId: 'miri' }), 'miri', '2026-12-19', people);
    expect(c.assigneeId).toBe('cris');
    expect(c.history[0]).toMatchObject({ by: 'miri', points: 10 });
    expect(completeChore(c, 'cris', '2026-12-20', people).assigneeId).toBe('miri');
  });
  it('la compra: lo tachado sale de la lista', () => {
    const c = completeChore(ch({ shopping: true, items: [{ id: '1', name: 'Leche', checked: true }, { id: '2', name: 'Pan', checked: false }] }), 'miri', '2026-12-19', people);
    expect(c.items!.map((i) => i.name)).toEqual(['Pan']);
  });
  it('puntos, gasto en premios, racha y nivel', () => {
    const chores = [ch({ history: [{ date: '2026-12-17', by: 'miri', points: 20 }, { date: '2026-12-18', by: 'miri', points: 30 }, { date: '2026-12-19', by: 'miri', points: 60 }] })];
    const rewards = [{ id: 'r', householdId: 'h', title: 'Peli', cost: 50, redeemed: [{ by: 'miri', date: '2026-12-19', cost: 50 }] }];
    const s = scoreFor({ chores, rewards }, 'miri', '2026-12-19');
    expect(s).toMatchObject({ earned: 110, balance: 60, streak: 3, weekCount: 3 });
    expect(s.level.n).toBe(2);
    expect(levelFor(0)).toMatchObject({ n: 1, to: 100 });
    expect(levelFor(300)).toMatchObject({ n: 3, from: 300, to: 600 });
  });
  it('reparto del domingo: equilibra por puntos', () => {
    const list = [ch({ id: 'a', owner: 'sunday', effort: 3 }), ch({ id: 'b', owner: 'sunday', effort: 2 }), ch({ id: 'c2', owner: 'sunday', effort: 1 })];
    expect(toDistribute(list, '2026-12-14')).toHaveLength(3);
    const plan = autoDistribute(list, ['miri', 'cris'], '2026-12-14');
    expect(plan.a).not.toBe(plan.b);
    expect(plan.c2).toBe(plan.b);
  });
});
