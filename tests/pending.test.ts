import { describe, expect, it } from 'vitest';
import { applyPendingFor, confirmTask, declineTask } from '../src/core/pending';
import { proposalToItem } from '../src/core/proposal';
import type { HouseData } from '../src/core/model';
import { person, pet, task, H } from './helpers';

const members = [person('mir', 0, { userId: 'u1' }), person('cris', 1), pet('sansa', 2)];

describe('pendiente de confirmar', () => {
  it('marca la tarea si se asigna a un adulto sin cuenta y lo quita al cambiar de responsable', () => {
    const t = applyPendingFor(task('t', 30, { assigneeId: 'cris' }), { members }, 'mir');
    expect(t.pendingFor).toBe('cris');
    expect(applyPendingFor({ ...t, assigneeId: 'mir' }, { members }, 'mir').pendingFor).toBeUndefined();
    expect(applyPendingFor(task('t', 30, { assigneeId: 'mir' }), { members }, 'mir').pendingFor).toBeUndefined();
  });
  it('una tarea de la mascota con responsable sin cuenta queda pendiente', () => {
    expect(applyPendingFor(task('t', 30, { memberId: 'sansa', assigneeId: 'cris' }), { members }, 'mir').pendingFor).toBe('cris');
  });
  it('al entrar: confirmar la mantiene; «no puedo» la devuelve a sin asignar', () => {
    const joined = [members[0], { ...members[1], userId: 'u2' }, members[2]];
    const t = task('t', 30, { assigneeId: 'cris', pendingFor: 'cris' });
    expect(applyPendingFor(confirmTask(t), { members: joined }, 'cris').pendingFor).toBeUndefined();
    const d = declineTask(task('t', 30, { memberId: 'cris', pendingFor: 'cris' }), 'cris');
    expect(d.memberId).toBeUndefined();
    expect(d.assigneeId).toBeUndefined();
    expect(d.pendingFor).toBeUndefined();
  });
  it('el organizador puede proponer tareas sin asignar o para quien esté libre', () => {
    const data = { household: { id: H }, members, tasks: [], commitments: [], routines: [] } as unknown as HouseData;
    const base = { kind: 'task' as const, title: 'Limpiar baño', icon: null, date: null, start: null, end: null, weekdays: [], repeatWeekly: false, durationMin: 30, withId: null, travelBefore: 0, travelAfter: 0, firstStep: null, reason: '' };
    const a = proposalToItem({ ...base, memberId: 'unassigned' }, data, '2026-12-08');
    const b = proposalToItem({ ...base, memberId: 'auto' }, data, '2026-12-08');
    expect(a.ok && a.coll === 'tasks' && !a.item.memberId && !a.item.autoAssign).toBe(true);
    expect(b.ok && b.coll === 'tasks' && b.item.autoAssign).toBe(true);
  });
});

describe('cubrir un día concreto', () => {
  it('una propuesta de rutina con fecha crea una excepción solo para ese día', () => {
    const data = { household: { id: H }, members, tasks: [], commitments: [], exceptions: [],
      routines: [{ id: 'r', householdId: H, memberId: 'sansa', title: 'Paseo', start: '12:00', end: '12:30', weekdays: [], needsCare: true }] } as unknown as HouseData;
    const base = { kind: 'routine' as const, memberId: 'sansa', title: 'Paseo', icon: null, start: '13:00', end: '13:30', weekdays: [], repeatWeekly: false, durationMin: null, travelBefore: 0, travelAfter: 0, firstStep: null, reason: '', changeId: 'r' };
    const c = proposalToItem({ ...base, date: '2026-12-09', withId: 'mir' }, data, '2026-12-08');
    expect(c.ok && c.coll === 'exceptions' && c.item.action === 'move' && c.item.caregiverId === 'mir' && c.item.newStart === '13:00').toBe(true);
  });
});

import { similarTask } from '../src/core/proposal';
describe('similarTask', () => {
  const base = { householdId: 'h', durationMin: 45, windowStart: '08:00', windowEnd: '20:00', done: false };
  const data = { tasks: [
    { ...base, id: 'a', title: 'Comprar todo para la cena', date: '2026-12-13' },
    { ...base, id: 'b', title: 'Limpiar el baño' },
  ] } as unknown as import('../src/core/model').HouseData;
  it('reconoce la misma tarea con otras palabras', () => {
    expect(similarTask(data, '🛒 Comprar todo para la cena (hummus incluido)', '2026-12-08')?.id).toBe('a');
    expect(similarTask(data, 'Comprar pan', '2026-12-08')).toBeUndefined();
    expect(similarTask(data, 'Limpiar la cocina', '2026-12-08')).toBeUndefined();
  });
});

describe('tarea nueva del organizador con hora', () => {
  it('respeta la hora propuesta', () => {
    const data = { household: { id: 'h' }, members: [{ id: 'mi', householdId: 'h', name: 'Mi', kind: 'person', canCare: true, color: '#000', isPriority: false, order: 0 }], tasks: [], commitments: [], routines: [] } as unknown as import('../src/core/model').HouseData;
    const base = { kind: 'task' as const, memberId: 'mi', title: 'Compra', icon: null, weekdays: [], repeatWeekly: false, withId: null, travelBefore: 0, travelAfter: 0, firstStep: null, taskId: null, changeId: null, reason: '' };
    const r = proposalToItem({ ...base, date: '2026-12-12', start: '14:00', end: '14:45', durationMin: 45 }, data, '2026-12-08');
    expect(r.ok && r.item).toMatchObject({ windowStart: '14:00', windowEnd: '14:45', accepted: true, date: '2026-12-12' });
    const r2 = proposalToItem({ ...base, date: null, start: null, end: null, durationMin: 45 }, data, '2026-12-08');
    expect(r2.ok && r2.item).toMatchObject({ windowStart: '08:00', windowEnd: '21:00' });
  });
});

describe('el organizador propone quitar', () => {
  const data = {
    household: { id: 'h' }, members: [], exceptions: [],
    commitments: [{ id: 'c', householdId: 'h', memberId: 'mi', title: 'Gym', date: '2026-12-01', start: '18:00', end: '19:00', repeatWeekly: true, travelBefore: 0, travelAfter: 0 }],
    routines: [{ id: 'r', householdId: 'h', memberId: 'p', title: 'Paseo', start: '12:00', end: '12:30', weekdays: [], needsCare: true }],
    tasks: [{ id: 't', householdId: 'h', title: 'Baño', durationMin: 30, windowStart: '08:00', windowEnd: '20:00', done: false }],
  } as unknown as import('../src/core/model').HouseData;
  const base = { memberId: 'mi', title: '', icon: null, start: null, end: null, weekdays: [], repeatWeekly: false, durationMin: null, withId: null, travelBefore: 0, travelAfter: 0, firstStep: null, taskId: null, reason: '', remove: true };
  it('un día de algo que se repite: solo ese día', () => {
    const c = proposalToItem({ ...base, kind: 'commitment', changeId: 'c', date: '2026-12-08' }, data, '2026-12-08');
    expect(c.ok && !c.del && c.coll === 'commitments' && (c.item as { skipDates?: string[] }).skipDates).toEqual(['2026-12-08']);
    const r = proposalToItem({ ...base, kind: 'routine', changeId: 'r', date: '2026-12-09' }, data, '2026-12-08');
    expect(r.ok && r.item).toMatchObject({ action: 'skip', routineId: 'r', date: '2026-12-09' });
  });
  it('del todo: se borra', () => {
    const t = proposalToItem({ ...base, kind: 'task', changeId: 't', date: null }, data, '2026-12-08');
    expect(t.ok && t.del && t.item.id).toBe('t');
    const c = proposalToItem({ ...base, kind: 'commitment', changeId: 'c', date: null }, data, '2026-12-08');
    expect(c.ok && c.del).toBe(true);
  });
});
