import { describe, expect, it } from 'vitest';
import { buildWeek } from '../src/core/planner/buildWeek';
import { remindersFor } from '../src/core/reminders';
import { localToUtc } from '../src/core/time';
import { commitment, input, person, pet, routine } from './helpers';

describe('localToUtc', () => {
  it('Oslo: invierno UTC+1 y verano UTC+2', () => {
    expect(localToUtc('2026-12-08', 15 * 60, 'Europe/Oslo').toISOString()).toBe('2026-12-08T14:00:00.000Z');
    expect(localToUtc('2026-07-08', 15 * 60, 'Europe/Oslo').toISOString()).toBe('2026-07-08T13:00:00.000Z');
  });
});

describe('remindersFor', () => {
  const ana = { ...person('ana', 0), userId: 'u1' };
  const beto = person('beto', 1); // sin cuenta: no recibe avisos
  const data = (extra = {}) => input({
    members: [ana, beto, pet('perro', 2)],
    commitments: [commitment('gym', 'ana', '2026-12-02', '18:00', '19:00', { travelBefore: 15 })],
    routines: [routine('paseo', 'perro', '12:00', '12:30', { preferredCaregiverId: 'ana', caregiverFixed: true })],
    ...extra,
  });
  it('avisa 5 min antes a quien lo hace, al salir si hay trayecto, y solo a quien tiene cuenta', () => {
    const d = data();
    const plan = buildWeek(d);
    const now = new Date('2026-12-02T08:00:00Z');
    const r = remindersFor({ ...d, household: { ...d.household, timezone: 'UTC' } }, plan.days, now, 24);
    const keys = r.map((x) => `${x.fireAt.slice(11, 16)} ${x.title}`);
    expect(keys.some((k) => k.startsWith('11:55') && k.endsWith('paseo'))).toBe(true);
    expect(keys.some((k) => k.startsWith('17:40') && k.includes('Ir a gym'))).toBe(true);
    expect(keys.some((k) => k.includes(' gym') && !k.includes('Ir a'))).toBe(false);
    expect(r.every((x) => x.memberId === 'ana')).toBe(true);
  });
  it('0 minutos = sin avisos de bloques; el domingo avisa para organizar la semana', () => {
    const d = data({ members: [{ ...ana, reminderMin: 0 }, beto, pet('perro', 2)] });
    const plan = buildWeek(d);
    const r = remindersFor({ ...d, household: { ...d.household, timezone: 'UTC' } }, plan.days, new Date('2026-12-06T08:00:00Z'), 24);
    expect(r.map((x) => x.title)).toEqual(['🗓️ Toca organizar la semana']);
    expect(r[0].fireAt).toBe('2026-12-06T17:00:00.000Z');
    expect(r[0].url).toBe('./?organizar=1');
  });
});

describe('aviso al terminar', () => {
  it('solo si la persona lo pide', () => {
    const ana = { ...person('ana', 0), userId: 'u1', askAfter: true };
    const d = input({ members: [ana, pet('perro', 1)], routines: [routine('paseo', 'perro', '12:00', '12:30', { preferredCaregiverId: 'ana', caregiverFixed: true })] });
    const r = remindersFor({ ...d, household: { ...d.household, timezone: 'UTC' } }, buildWeek(d).days, new Date('2026-12-02T08:00:00Z'), 12);
    expect(r.filter((x) => x.title.startsWith('¿Cómo ha ido?')).map((x) => x.fireAt)).toEqual(['2026-12-02T12:30:00.000Z']);
  });
});

describe('avisos de casa y día de organizar', () => {
  it('aviso de casa por la mañana y organizar el día elegido', () => {
    const ana = { ...person('ana', 0), userId: 'u1', reminderMin: 0, planDay: 6, planTime: '10:30', choresAt: '08:15' };
    const d = input({ members: [ana] });
    const chores = [{ id: 'c', householdId: 'h', title: 'Basura', icon: '🗑️', freq: { type: 'days' as const, n: 2 }, owner: 'fixed' as const, assigneeId: 'ana', effort: 1 as const, startDate: '2026-12-05', history: [] }];
    const r = remindersFor({ ...d, chores, household: { ...d.household, timezone: 'UTC' } }, buildWeek(d).days, new Date('2026-12-05T07:00:00Z'), 12);
    expect(r.map((x) => [x.title, x.fireAt])).toEqual([
      ['🏠 Hoy en casa · 15 ⭐ en juego', '2026-12-05T08:15:00.000Z'],
      ['🗓️ Toca organizar la semana', '2026-12-05T10:30:00.000Z'],
    ]);
    expect(r[0].body).toBe('🗑️ Basura');
  });
});
