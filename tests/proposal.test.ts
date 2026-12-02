import { describe, expect, it } from 'vitest';
import { proposalToItem, type ProposedBlock } from '../src/core/proposal';
import type { HouseData } from '../src/core/model';
import { H, person, pet } from './helpers';

const data: HouseData = {
  household: { id: H, name: 'Casa', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 },
  members: [person('mir', 0), person('cris', 1), pet('sansa', 2)],
  templates: [], routines: [], exceptions: [], commitments: [], tasks: [], notes: [], lists: [], products: [],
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
