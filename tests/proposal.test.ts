import { describe, expect, it } from 'vitest';
import { proposalToItem, type ProposedBlock } from '../src/core/proposal';
import type { HouseData } from '../src/core/model';
import { H, person, pet } from './helpers';

const data: HouseData = {
  household: { id: H, name: 'Casa', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 },
  members: [person('mir', 0), person('cris', 1), pet('sansa', 2)],
  templates: [], routines: [], exceptions: [], commitments: [], tasks: [], notes: [], lists: [], products: [], trips: [], prices: [], logs: [], goals: [],
};
const base: ProposedBlock = {
  kind: 'commitment', memberId: 'mir', title: 'Médico', icon: null, date: '2026-12-03', start: '10:00', end: '11:00',
  weekdays: [], repeatWeekly: false, durationMin: null, withId: null, travelBefore: 15, travelAfter: 15, firstStep: null, reason: '',
};

describe('propuestas del organizador', () => {
  it('crea un compromiso nuevo con id propio', () => {
    const r = proposalToItem(base, data, '2026-12-02', 'mir');
    expect(r.ok && r.coll).toBe('commitments');
    if (r.ok) expect(r.item).toMatchObject({ memberId: 'mir', date: '2026-12-03', travelBefore: 15, createdBy: 'mir' });
  });

  it('si una persona va con la mascota, el bloque es de la mascota y la persona la acompaña', () => {
    const r = proposalToItem({ ...base, title: 'Veterinario', withId: 'sansa' }, data, '2026-12-02');
    expect(r.ok).toBe(true);
    if (r.ok && r.coll === 'commitments') expect(r.item).toMatchObject({ memberId: 'sansa', caregiverId: 'mir', needsCare: true, caregiverFixed: true });
  });

  it('una rutina de mascota necesita compañía aunque no se diga', () => {
    const r = proposalToItem({ ...base, kind: 'routine', memberId: 'sansa', title: 'Paseo', date: null, weekdays: [1, 3, 9] }, data, '2026-12-02');
    if (!r.ok || r.coll !== 'routines') throw new Error('esperaba rutina');
    expect(r.item.needsCare).toBe(true);
    expect(r.item.weekdays).toEqual([1, 3]);
  });

  it('una tarea sin fecha va a la semana de hoy', () => {
    const r = proposalToItem({ ...base, kind: 'task', title: 'Cocinar', date: null, start: null, end: null, durationMin: 60 }, data, '2026-12-02');
    if (!r.ok || r.coll !== 'tasks') throw new Error('esperaba tarea');
    expect(r.item.weekOf).toBe('2026-11-30');
  });

  it('rechaza miembros desconocidos y horas imposibles', () => {
    expect(proposalToItem({ ...base, memberId: 'nadie' }, data, '2026-12-02').ok).toBe(false);
    expect(proposalToItem({ ...base, start: '25:00' }, data, '2026-12-02').ok).toBe(false);
    expect(proposalToItem({ ...base, date: null }, data, '2026-12-02').ok).toBe(false);
  });
});

describe('asignar tareas pendientes', () => {
  const withPending: HouseData = {
    ...data,
    members: [person('mir', 0), person('cris', 1, { absences: [{ id: 'v', from: '2026-12-04', to: '2026-12-06' }] }), pet('sansa', 2), person('peque', 3, { canCare: false })],
    tasks: [{ id: 'k1', householdId: H, title: 'Limpiar baño', durationMin: 30, weekOf: '2026-11-30', windowStart: '08:00', windowEnd: '21:00', done: false }],
  };
  const assign = { ...base, kind: 'task' as const, taskId: 'k1', memberId: 'mir', date: '2026-12-03', start: '17:00', end: '18:00' };

  it('asigna la tarea pendiente existente (mismo id) en la franja propuesta', () => {
    const r = proposalToItem(assign, withPending, '2026-12-02');
    if (!r.ok || r.coll !== 'tasks') throw new Error('esperaba tarea');
    expect(r.item).toMatchObject({ id: 'k1', assigneeId: 'mir', date: '2026-12-03', windowStart: '17:00', windowEnd: '18:00' });
  });

  it('no asigna a mascotas, peques ni a quien está de viaje', () => {
    expect(proposalToItem({ ...assign, memberId: 'sansa' }, withPending, '2026-12-02').ok).toBe(false);
    expect(proposalToItem({ ...assign, memberId: 'peque' }, withPending, '2026-12-02').ok).toBe(false);
    expect(proposalToItem({ ...assign, memberId: 'cris', date: '2026-12-05' }, withPending, '2026-12-02').ok).toBe(false);
  });
});

describe('cambiar horarios existentes', () => {
  const withFixed: HouseData = {
    ...data,
    routines: [{ id: 'r1', householdId: H, memberId: 'sansa', title: 'Paseo', start: '12:00', end: '12:30', weekdays: [], needsCare: true }],
    commitments: [{ id: 'c1', householdId: H, memberId: 'mir', title: 'Inglés', date: '2026-11-30', start: '10:30', end: '11:30', repeatWeekly: true, weekdays: [1, 5], travelBefore: 0, travelAfter: 0 }],
  };
  it('mueve la hora de una rutina sin tocar nada más', () => {
    const r = proposalToItem({ ...base, kind: 'routine', changeId: 'r1', memberId: 'sansa', start: '12:30', end: '13:00', date: null }, withFixed, '2026-12-07');
    if (!r.ok || r.coll !== 'routines') throw new Error('esperaba rutina');
    expect(r.item).toMatchObject({ id: 'r1', start: '12:30', end: '13:00', weekdays: [], needsCare: true });
  });
  it('cambia los días de un horario fijo semanal', () => {
    const r = proposalToItem({ ...base, changeId: 'c1', start: null, end: null, weekdays: [1, 4], date: null }, withFixed, '2026-12-07');
    if (!r.ok || r.coll !== 'commitments') throw new Error('esperaba compromiso');
    expect(r.item).toMatchObject({ id: 'c1', start: '10:30', weekdays: [1, 4] });
  });
  it('rechaza cambios a cosas que no existen', () => {
    expect(proposalToItem({ ...base, changeId: 'nada' }, withFixed, '2026-12-07').ok).toBe(false);
  });
});
