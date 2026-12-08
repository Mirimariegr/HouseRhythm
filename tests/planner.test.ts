import { describe, expect, it } from 'vitest';
import { buildWeek } from '../src/core/planner/buildWeek';
import { commitment, input, person, pet, routine, task } from './helpers';

const day = (plan: ReturnType<typeof buildWeek>, date: string) => plan.days.find((d) => d.date === date)!;
const block = (plan: ReturnType<typeof buildWeek>, date: string, sourceId: string) =>
  day(plan, date).blocks.find((b) => b.sourceId === sourceId)!;

const A = person('ana', 0);
const B = person('beto', 1);
const P = pet('perro', 2);

describe('buildWeek', () => {
  it('un turno fijo ocupa a una persona y obliga a que otra acompañe a la mascota', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      routines: [routine('paseo', 'perro', '07:00', '07:30', { preferredCaregiverId: 'ana' })],
      commitments: [commitment('turno', 'ana', '2026-12-01', '06:00', '14:00')],
    }));
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('beto');
    expect(block(plan, '2026-12-02', 'paseo').caregiverId).toBe('ana');
  });

  it('si nadie está libre aparece el conflicto', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      routines: [routine('paseo', 'perro', '07:00', '07:30')],
      commitments: [
        commitment('t1', 'ana', '2026-12-01', '06:00', '14:00'),
        commitment('t2', 'beto', '2026-12-01', '06:30', '08:00'),
      ],
    }));
    const b = block(plan, '2026-12-01', 'paseo');
    expect(b.caregiverId).toBeUndefined();
    expect(b.severity).toBe('conflict');
    expect(b.warning).toBe('Nadie está libre para estar con perro');
    expect(day(plan, '2026-12-01').hasConflict).toBe(true);
    expect(day(plan, '2026-12-02').hasConflict).toBe(false);
  });

  it('elige a la persona preferida cuando está libre', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      routines: [routine('paseo', 'perro', '07:00', '07:30', { preferredCaregiverId: 'beto' })],
    }));
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('beto');
  });

  it('sin preferencia elige a quien tiene menos carga ese día', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      routines: [routine('paseo', 'perro', '18:00', '18:30')],
      commitments: [commitment('clase', 'ana', '2026-12-01', '09:00', '10:00')],
    }));
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('beto');
    // Empate (sin carga): el orden de la casa.
    expect(block(plan, '2026-12-02', 'paseo').caregiverId).toBe('ana');
  });

  it('parte un turno nocturno en dos días', () => {
    const plan = buildWeek(input({
      members: [A],
      commitments: [commitment('noche', 'ana', '2026-12-01', '22:00', '06:00')],
    }));
    const tue = day(plan, '2026-12-01').blocks.filter((b) => b.sourceId === 'noche');
    const wed = day(plan, '2026-12-02').blocks.filter((b) => b.sourceId === 'noche');
    expect(tue.map((b) => [b.start, b.end])).toEqual([[22 * 60, 24 * 60]]);
    expect(wed.map((b) => [b.start, b.end])).toEqual([[0, 6 * 60]]);
  });

  it('un turno nocturno del domingo anterior ocupa el lunes', () => {
    const plan = buildWeek(input({
      members: [A],
      commitments: [commitment('noche', 'ana', '2026-11-29', '22:00', '06:00')],
    }));
    expect(day(plan, '2026-11-30').blocks.map((b) => [b.start, b.end])).toEqual([[0, 360]]);
  });

  it('un compromiso semanal aparece en las semanas siguientes pero no en las anteriores', () => {
    const c = commitment('ingles', 'ana', '2026-12-04', '10:30', '11:30', { repeatWeekly: true });
    const has = (weekStart: string, date: string) =>
      buildWeek(input({ members: [A], commitments: [c], weekStart })).days.find((d) => d.date === date)!
        .blocks.some((b) => b.sourceId === 'ingles');
    expect(has('2026-11-23', '2026-11-27')).toBe(false);
    expect(has('2026-11-30', '2026-12-04')).toBe(true);
    expect(has('2026-12-07', '2026-12-11')).toBe(true);
    expect(has('2027-01-04', '2027-01-08')).toBe(true);
    expect(has('2026-12-07', '2026-12-10')).toBe(false);
  });

  it('el desplazamiento cuenta como tiempo ocupado', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      routines: [routine('paseo', 'perro', '17:35', '17:45', { preferredCaregiverId: 'ana' })],
      commitments: [commitment('club', 'ana', '2026-12-01', '17:45', '20:30', { travelBefore: 15, travelAfter: 15 })],
    }));
    const tue = day(plan, '2026-12-01').blocks;
    expect(tue.filter((b) => b.level === 'travel').map((b) => [b.start, b.end])).toEqual([[1050, 1065], [1230, 1245]]);
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('beto');
  });

  it('marca como conflicto dos compromisos fijos que se solapan', () => {
    const plan = buildWeek(input({
      members: [A],
      commitments: [
        commitment('medico', 'ana', '2026-12-01', '10:00', '11:00'),
        commitment('clase', 'ana', '2026-12-01', '10:30', '11:30'),
      ],
    }));
    expect(block(plan, '2026-12-01', 'medico').severity).toBe('conflict');
    expect(block(plan, '2026-12-01', 'clase').warning).toContain('medico');
  });

  it('una tarea flexible que no cabe acaba en «Sin hueco»', () => {
    const plan = buildWeek(input({
      members: [A],
      tasks: [task('enorme', 14 * 60, { memberId: 'ana' }), task('cocinar', 60, { memberId: 'ana' })],
    }));
    expect(plan.unplacedTasks.map((u) => u.task.id)).toEqual(['enorme']);
    const cook = day(plan, '2026-12-01').blocks.find((b) => b.sourceId === 'cocinar')!;
    expect([cook.start, cook.end]).toEqual([8 * 60, 9 * 60]);
  });

  it('las tareas sin fecha empiezan hoy, no en días pasados', () => {
    const plan = buildWeek(input({ members: [A], tasks: [task('recados', 45, { memberId: 'ana' })] }));
    expect(day(plan, '2026-11-30').blocks).toHaveLength(0);
    expect(day(plan, '2026-12-01').blocks).toHaveLength(1);
  });

  it('una tarea divisible se parte en trozos dentro de los huecos', () => {
    const plan = buildWeek(input({
      members: [A],
      commitments: [commitment('clase', 'ana', '2026-12-01', '09:00', '10:00')],
      tasks: [task('estudiar', 120, { memberId: 'ana', date: '2026-12-01', splittable: true, minChunkMin: 25, maxChunkMin: 50 })],
    }));
    const parts = day(plan, '2026-12-01').blocks.filter((b) => b.sourceId === 'estudiar').map((b) => [b.start, b.end]);
    expect(parts).toEqual([[480, 530], [600, 650], [650, 670]]);
    expect(plan.unplacedTasks).toHaveLength(0);
  });

  it('una tarea de la mascota la hace una persona libre y aparece en su agenda', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      commitments: [commitment('turno', 'ana', '2026-12-01', '06:00', '16:00')],
      tasks: [task('bañar', 30, { memberId: 'perro', date: '2026-12-01' })],
    }));
    const b = block(plan, '2026-12-01', 'bañar');
    expect(b.memberId).toBe('perro');
    expect(b.caregiverId).toBe('beto');
  });

  it('una excepción anula la rutina un día concreto', () => {
    const plan = buildWeek(input({
      members: [A, P],
      routines: [routine('paseo', 'perro', '12:00', '12:30')],
      exceptions: [{ id: 'x', householdId: 'h', routineId: 'paseo', date: '2026-12-02', action: 'skip' }],
    }));
    expect(block(plan, '2026-12-01', 'paseo')).toBeDefined();
    expect(block(plan, '2026-12-02', 'paseo')).toBeUndefined();
    expect(block(plan, '2026-12-03', 'paseo')).toBeDefined();
  });

  it('una excepción puede mover la rutina o cambiar quién la hace', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      routines: [routine('paseo', 'perro', '12:00', '12:30', { preferredCaregiverId: 'ana' })],
      exceptions: [
        { id: 'x1', householdId: 'h', routineId: 'paseo', date: '2026-12-02', action: 'reassign', caregiverId: 'beto' },
        { id: 'x2', householdId: 'h', routineId: 'paseo', date: '2026-12-03', action: 'move', newStart: '13:00', newEnd: '13:30' },
      ],
    }));
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('ana');
    expect(block(plan, '2026-12-02', 'paseo').caregiverId).toBe('beto');
    expect(block(plan, '2026-12-03', 'paseo').start).toBe(13 * 60);
  });

  it('«lo hago yo» a mano vale aunque esa persona esté ocupada: aviso, no conflicto', () => {
    const plan = buildWeek(input({
      members: [A, P],
      commitments: [commitment('reunion', 'ana', '2026-12-02', '17:00', '19:00')],
      routines: [routine('paseo', 'perro', '17:30', '18:30', { preferredCaregiverId: 'ana', caregiverFixed: true })],
      exceptions: [{ id: 'x1', householdId: 'h', routineId: 'paseo', date: '2026-12-02', action: 'reassign', caregiverId: 'ana' }],
    }));
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('ana');
    const b = block(plan, '2026-12-02', 'paseo');
    expect(b.caregiverId).toBe('ana');
    expect(b.severity).toBe('warning');
    expect(b.warning).toContain('reunion');
  });

  it('las rutinas del miembro prioritario se colocan antes que las de los demás', () => {
    const plan = buildWeek(input({
      members: [A, P],
      routines: [
        routine('desayuno-ana', 'ana', '07:00', '07:30', { needsCare: false }),
        routine('paseo', 'perro', '07:00', '07:30'),
      ],
    }));
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('ana');
    expect(block(plan, '2026-12-01', 'desayuno-ana').severity).toBe('warning');
  });
});

describe('rutina durante una cita de la mascota', () => {
  it('la cubre quien la acompaña a la cita, sin conflicto', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      routines: [routine('rato', 'perro', '10:30', '10:45')],
      commitments: [commitment('vet', 'perro', '2026-12-03', '10:00', '10:45', { needsCare: true, caregiverId: 'beto', travelBefore: 15, travelAfter: 15 })],
    }));
    const b = block(plan, '2026-12-03', 'rato');
    expect(b.caregiverId).toBe('beto');
    expect(b.severity).toBe('warning');
    expect(day(plan, '2026-12-03').hasConflict).toBe(false);
    expect(block(plan, '2026-12-03', 'vet').caregiverId).toBe('beto');
  });
});

describe('ir con una persona concreta', () => {
  it('si tiene que ser esa persona y está ocupada, sale conflicto aunque haya otra libre', () => {
    const plan = buildWeek(input({
      members: [A, B, P],
      commitments: [
        commitment('vet', 'perro', '2026-12-01', '10:00', '11:00', { needsCare: true, caregiverId: 'ana', caregiverFixed: true }),
        commitment('turno', 'ana', '2026-12-01', '06:00', '14:00'),
      ],
    }));
    const b = block(plan, '2026-12-01', 'vet');
    expect(b.caregiverId).toBeUndefined();
    expect(b.severity).toBe('conflict');
    expect(b.warning).toBe('ana no está libre para estar con perro');
  });

  it('una persona puede ir con otra persona (cita médica acompañada)', () => {
    const plan = buildWeek(input({
      members: [A, B],
      commitments: [commitment('medico', 'ana', '2026-12-02', '09:00', '10:00', { needsCare: true, caregiverId: 'beto', caregiverFixed: true })],
      tasks: [task('recados', 60, { memberId: 'beto', date: '2026-12-02', windowStart: '09:00', windowEnd: '11:00' })],
    }));
    expect(block(plan, '2026-12-02', 'medico').caregiverId).toBe('beto');
    const r = block(plan, '2026-12-02', 'recados');
    expect(r.start).toBe(10 * 60);
  });
});

describe('inactivos, viajes y tareas sin asignar', () => {
  it('quien está de viaje no acompaña y sus rutinas no aparecen esos días', () => {
    const anaViaje = person('ana', 0, { absences: [{ id: 'v', from: '2026-12-01', to: '2026-12-02' }] });
    const plan = buildWeek(input({
      members: [anaViaje, B, P],
      routines: [routine('paseo', 'perro', '07:00', '07:30', { preferredCaregiverId: 'ana' }), routine('desayuno', 'ana', '08:00', '08:30', { needsCare: false })],
    }));
    expect(block(plan, '2026-12-01', 'paseo').caregiverId).toBe('beto');
    expect(block(plan, '2026-12-02', 'desayuno')).toBeUndefined();
    expect(block(plan, '2026-12-03', 'paseo').caregiverId).toBe('ana');
    expect(block(plan, '2026-12-03', 'desayuno')).toBeDefined();
  });

  it('si la única persona está inactiva, la mascota queda sin nadie y se avisa', () => {
    const plan = buildWeek(input({ members: [person('ana', 0, { inactive: true }), P], routines: [routine('paseo', 'perro', '07:00', '07:30')] }));
    expect(block(plan, '2026-12-01', 'paseo').severity).toBe('conflict');
  });

  it('las tareas de la casa sin asignar no se colocan: quedan pendientes', () => {
    const plan = buildWeek(input({
      members: [A, B],
      tasks: [task('limpiar', 30, { weekOf: '2026-11-30' }), task('ya', 30, { weekOf: '2026-11-30', assigneeId: 'beto' })],
    }));
    expect(plan.pendingTasks.map((t) => t.id)).toEqual(['limpiar']);
    expect(plan.days.flatMap((d) => d.blocks).some((b) => b.sourceId === 'limpiar')).toBe(false);
    expect(plan.days.flatMap((d) => d.blocks).find((b) => b.sourceId === 'ya')?.memberId).toBe('beto');
  });

  it('una tarea asignada a alguien de viaje ese día va a «Para recolocar»', () => {
    const plan = buildWeek(input({
      members: [person('ana', 0, { absences: [{ id: 'v', from: '2026-12-03', to: '2026-12-03' }] })],
      tasks: [task('recados', 30, { memberId: 'ana', date: '2026-12-03' })],
    }));
    expect(plan.unplacedTasks.map((u) => u.task.id)).toEqual(['recados']);
  });
});

describe('horario fijo repetido y tareas automáticas', () => {
  it('un horario fijo puede repetirse varios días de la semana', () => {
    const plan = buildWeek(input({
      members: [A],
      commitments: [commitment('gym', 'ana', '2026-11-30', '18:00', '19:00', { repeatWeekly: true, weekdays: [1, 3, 5] })],
    }));
    const days = plan.days.filter((d) => d.blocks.some((b) => b.sourceId === 'gym')).map((d) => d.date);
    expect(days).toEqual(['2026-11-30', '2026-12-02', '2026-12-04']);
  });

  it('una tarea automática va a quien esté libre, solo entre los responsables', () => {
    const C = person('carla', 2);
    const plan = buildWeek(input({
      members: [A, B, C],
      commitments: [commitment('turno', 'beto', '2026-12-01', '06:00', '22:00')],
      tasks: [task('baño', 30, { date: '2026-12-01', autoAssign: true, candidates: ['beto', 'carla'] })],
    }));
    expect(plan.pendingTasks).toHaveLength(0);
    expect(block(plan, '2026-12-01', 'baño').memberId).toBe('carla');
  });
});

import { acceptSuggestion } from '../src/core/accept';

describe('sugerencias de tareas', () => {
  it('una tarea colocada por la app es una sugerencia hasta que se acepta, y al aceptarla se queda fija', () => {
    const data = {
      household: { id: 'h', name: 'Casa', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 },
      members: [A, B], templates: [], routines: [], exceptions: [], commitments: [],
      tasks: [task('baño', 30, { date: '2026-12-02', autoAssign: true })],
      notes: [], lists: [], products: [], trips: [], prices: [], logs: [], goals: [],
    };
    const plan = buildWeek({ ...data, weekStart: '2026-11-30', today: '2026-12-01' });
    const b = block(plan, '2026-12-02', 'baño');
    expect(b.suggested).toBe(true);
    const accepted = acceptSuggestion(data, b)!;
    expect(accepted).toMatchObject({ accepted: true, date: '2026-12-02', windowStart: '08:00', windowEnd: '08:30', assigneeId: b.memberId, autoAssign: false });
    const plan2 = buildWeek({ ...data, tasks: [accepted], weekStart: '2026-11-30', today: '2026-12-01' });
    const b2 = block(plan2, '2026-12-02', 'baño');
    expect(b2.suggested).toBe(false);
    expect([b2.start, b2.end, b2.memberId]).toEqual([b.start, b.end, b.memberId]);
  });
});

describe('fecha «Desde» de un plan semanal', () => {
  it('no aparece el día «Desde» si ese día de la semana no está marcado', () => {
    const plan = buildWeek(input({
      weekStart: '2026-12-07',
      members: [A],
      commitments: [commitment('correr', 'ana', '2026-12-08', '08:00', '09:00', { repeatWeekly: true, weekdays: [0] })],
    }));
    const days = plan.days.filter((d) => d.blocks.some((b) => b.sourceId === 'correr')).map((d) => d.date);
    expect(days).toEqual(['2026-12-13']);
  });
});

describe('tarea con hora elegida a mano', () => {
  it('se queda a esa hora aunque se solape, con aviso', () => {
    const plan = buildWeek(input({
      members: [person('ana', 0)],
      commitments: [commitment('c', 'ana', '2026-12-02', '16:00', '18:00')],
      tasks: [task('baño', 45, { assigneeId: 'ana', date: '2026-12-02', windowStart: '16:30', windowEnd: '17:15', accepted: true })],
    }));
    const b = block(plan, '2026-12-02', 'baño');
    expect(b?.start).toBe(16 * 60 + 30);
    expect(b?.severity).toBe('warning');
    expect(plan.unplacedTasks).toHaveLength(0);
  });
});

describe('trabajo interrumpible', () => {
  const pets = [person('mir', 0), pet('sansa', 1)];
  const work = (extra = {}) => commitment('tlab', 'mir', '2026-12-02', '09:00', '17:00', { title: 'Tlab', ...extra });
  const walk = routine('paseo', 'sansa', '12:00', '12:10');
  it('sin marcar: nadie está libre para el paseo', () => {
    const plan = buildWeek(input({ members: pets, commitments: [work()], routines: [walk] }));
    expect(block(plan, '2026-12-02', 'paseo').severity).toBe('conflict');
  });
  it('interrumpible: mete el paseo de 10 min como pausa', () => {
    const plan = buildWeek(input({ members: pets, commitments: [work({ interruptible: true })], routines: [walk] }));
    const b = block(plan, '2026-12-02', 'paseo');
    expect(b.caregiverId).toBe('mir');
    expect(b.severity).toBe('warning');
    expect(b.warning).toContain('Tlab');
  });
  it('interrumpible solo los días de teletrabajo', () => {
    // 2026-12-01 martes (oficina), 2026-12-02 miércoles (casa).
    const c = commitment('tlab', 'mir', '2026-11-30', '09:00', '17:00', { title: 'Tlab', repeatWeekly: true, weekdays: [1, 2, 3, 4, 5], interruptible: true, interruptibleDays: [3] });
    const plan = buildWeek(input({ members: pets, commitments: [c], routines: [walk] }));
    expect(block(plan, '2026-12-02', 'paseo').caregiverId).toBe('mir');
    expect(block(plan, '2026-12-01', 'paseo').severity).toBe('conflict');
  });
  it('interrumpible no sirve para ratos largos ni para tareas', () => {
    const long = routine('largo', 'sansa', '12:00', '13:30');
    const plan = buildWeek(input({ members: pets, commitments: [work({ interruptible: true })], routines: [long], tasks: [task('t', 30, { assigneeId: 'mir', date: '2026-12-02', windowStart: '09:00', windowEnd: '17:00' })] }));
    expect(block(plan, '2026-12-02', 'largo').severity).toBe('conflict');
    expect(plan.unplacedTasks).toHaveLength(1);
  });
});

describe('sugerencias de hoy', () => {
  it('no pone una tarea de hoy en una hora que ya ha pasado', () => {
    const plan = buildWeek(input({ members: [person('ana', 0)], tasks: [task('zapatos', 15, { assigneeId: 'ana', date: '2026-12-01' })], nowMin: 15 * 60 + 58 }));
    expect(block(plan, '2026-12-01', 'zapatos').start).toBe(16 * 60);
  });
  it('respeta la hora de cierre: si ya no da tiempo hoy, no la pone de madrugada', () => {
    const plan = buildWeek(input({ members: [person('ana', 0)], tasks: [task('recoger', 30, { assigneeId: 'ana', date: '2026-12-01', windowEnd: '16:00' })], nowMin: 15 * 60 + 50 }));
    expect(day(plan, '2026-12-01').blocks.find((b) => b.sourceId === 'recoger')).toBeUndefined();
    expect(plan.unplacedTasks).toHaveLength(1);
  });
});

import { moveBlock } from '../src/core/moveBlock';
describe('acortar o alargar desde el borde', () => {
  it('en una tarea cambia la duración y la deja a esa hora', () => {
    const d = input({ members: [person('ana', 0)], tasks: [task('t', 60, { assigneeId: 'ana', date: '2026-12-02' })] });
    const b = buildWeek(d).days.flatMap((x) => x.blocks).find((x) => x.sourceId === 't')!;
    const [c] = moveBlock(d as never, b, b.date, b.start, 'one', b.start + 30);
    expect(c.item).toMatchObject({ durationMin: 30, accepted: true });
  });
});
