import type { Household, Template } from './model';
import { uid } from './ids';

type Seed = Omit<Template, 'id' | 'householdId' | 'aliases' | 'travelBefore' | 'travelAfter' | 'needsCare'> &
  Partial<Pick<Template, 'aliases' | 'travelBefore' | 'travelAfter' | 'needsCare'>>;

/** Actividades predefinidas que recibe cada casa nueva. Se pueden editar o borrar. */
const SEEDS: Seed[] = [
  { kind: 'commitment', name: 'Turno de mañana', displayTitle: 'Trabajo', icon: '💼', start: '07:00', end: '15:00', aliases: ['de mañana', 'mañana', 'morning shift'] },
  { kind: 'commitment', name: 'Turno de tarde', displayTitle: 'Trabajo', icon: '💼', start: '15:00', end: '23:00', aliases: ['de tarde', 'tarde', 'afternoon shift'] },
  { kind: 'commitment', name: 'Turno de noche', displayTitle: 'Trabajo', icon: '🌙', start: '23:00', end: '07:00', aliases: ['de noche', 'noche', 'night shift'] },
  { kind: 'commitment', name: 'Cita médica', displayTitle: 'Médico', icon: '🩺', durationMin: 60, travelBefore: 15, travelAfter: 15 },
  { kind: 'commitment', name: 'Veterinario', displayTitle: 'Veterinario', icon: '🏥', durationMin: 60, travelBefore: 15, travelAfter: 15, needsCare: true },
  { kind: 'commitment', name: 'Clase', displayTitle: 'Clase', icon: '📚', durationMin: 60 },
  { kind: 'routine', name: 'Paseo', displayTitle: 'Paseo', icon: '🦮', durationMin: 30, needsCare: true },
  { kind: 'routine', name: 'Comida mascota', displayTitle: 'Comida', icon: '🥣', durationMin: 15, needsCare: true },
  { kind: 'routine', name: 'Pipí', displayTitle: 'Pipí', icon: '🌿', durationMin: 10, needsCare: true },
  { kind: 'routine', name: 'Rato juntos', displayTitle: 'Rato juntos', icon: '🤍', durationMin: 15, needsCare: true },
  { kind: 'routine', name: 'Desayuno', displayTitle: 'Desayuno', icon: '☕', durationMin: 20 },
  { kind: 'task', name: 'Cocinar', displayTitle: 'Cocinar', icon: '🍳', durationMin: 60 },
  { kind: 'task', name: 'Estudiar', displayTitle: 'Estudiar', icon: '📖', durationMin: 25 },
  { kind: 'task', name: 'Recados', displayTitle: 'Recados', icon: '🛍️', durationMin: 45 },
  { kind: 'task', name: 'Compra', displayTitle: 'Compra', icon: '🛒', durationMin: 45 },
  { kind: 'task', name: 'Limpieza', displayTitle: 'Limpieza', icon: '🧽', durationMin: 30 },
  { kind: 'task', name: 'Lavadora', displayTitle: 'Lavadora', icon: '🧺', durationMin: 15 },
  { kind: 'task', name: 'Bañar a la mascota', displayTitle: 'Baño', icon: '🛁', durationMin: 30, needsCare: true },
];

export function builtinTemplates(householdId: string): Template[] {
  return SEEDS.map((s) => ({
    aliases: [],
    travelBefore: 0,
    travelAfter: 0,
    needsCare: false,
    ...s,
    id: uid('tpl'),
    householdId,
    builtin: true,
  }));
}

export function newHousehold(name: string): Household {
  return { id: uid('h'), name, timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 };
}

export const MEMBER_COLORS = ['#7c3aed', '#0284c7', '#d97706', '#059669', '#db2777', '#dc2626', '#4f46e5', '#64748b'];
export const PERSON_EMOJIS = ['👩', '👨', '🧑', '👧', '👦', '👵', '👴', '🧔', '👩‍🦱', '👨‍🦰'];
export const PET_EMOJIS = ['🐶', '🐕', '🐩', '🐱', '🐈', '🐰', '🐹', '🐦', '🐢', '🐠'];
export const ACTIVITY_ICONS = ['💼', '🩺', '📚', '🦮', '🥣', '🌿', '🤍', '🎾', '🐱', '🏡', '🌙', '🍳', '📖', '🛒', '🧽', '🧺', '🛁', '💻', '🎤', '🇬🇧', '🏋️', '🚗', '📞', '✨'];
