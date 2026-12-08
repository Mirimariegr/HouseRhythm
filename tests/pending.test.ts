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
