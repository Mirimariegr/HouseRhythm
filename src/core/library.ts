import type { Category, Household, Product, ShoppingList, Template } from './model';
import { uid } from './ids';

type Seed = Omit<Template, 'id' | 'householdId' | 'aliases' | 'travelBefore' | 'travelAfter' | 'needsCare'> &
  Partial<Pick<Template, 'aliases' | 'travelBefore' | 'travelAfter' | 'needsCare'>>;

/** Actividades predefinidas que recibe cada casa nueva. Se pueden editar o borrar. */
const SEEDS: Seed[] = [
  { kind: 'commitment', category: 'trabajo', name: 'Trabajo mañana', displayTitle: 'Trabajo', icon: '💼', start: '07:00', end: '15:00', aliases: ['de mañana', 'mañana', 'turno de mañana', 'morning shift'] },
  { kind: 'commitment', category: 'trabajo', name: 'Trabajo tarde', displayTitle: 'Trabajo', icon: '💼', start: '15:00', end: '23:00', aliases: ['de tarde', 'tarde', 'turno de tarde', 'afternoon shift'] },
  { kind: 'commitment', category: 'trabajo', name: 'Trabajo noche', displayTitle: 'Trabajo', icon: '🌙', start: '23:00', end: '07:00', aliases: ['de noche', 'noche', 'turno de noche', 'night shift'] },
  { kind: 'commitment', category: 'trabajo', name: 'Reunión de trabajo', displayTitle: 'Reunión', icon: '👥', durationMin: 60, aliases: ['reunión', 'meeting'] },
  { kind: 'commitment', category: 'salud', name: 'Cita médica', displayTitle: 'Médico', icon: '🩺', durationMin: 60, travelBefore: 15, travelAfter: 15 },
  { kind: 'commitment', category: 'mascotas', name: 'Veterinario', displayTitle: 'Veterinario', icon: '🏥', durationMin: 60, travelBefore: 15, travelAfter: 15, needsCare: true },
  { kind: 'commitment', category: 'estudios', name: 'Clase', displayTitle: 'Clase', icon: '📚', durationMin: 60 },
  { kind: 'routine', category: 'mascotas', name: 'Paseo', displayTitle: 'Paseo', icon: '🦮', durationMin: 30, needsCare: true },
  { kind: 'routine', category: 'mascotas', name: 'Comida mascota', displayTitle: 'Comida', icon: '🥣', durationMin: 15, needsCare: true },
  { kind: 'routine', category: 'mascotas', name: 'Pipí', displayTitle: 'Pipí', icon: '🌿', durationMin: 10, needsCare: true },
  { kind: 'routine', category: 'mascotas', name: 'Rato juntos', displayTitle: 'Rato juntos', icon: '🤍', durationMin: 15, needsCare: true },
  { kind: 'routine', category: 'casa', name: 'Desayuno', displayTitle: 'Desayuno', icon: '☕', durationMin: 20 },
  { kind: 'task', category: 'trabajo', name: 'Horas de trabajo', displayTitle: 'Trabajo', icon: '💻', durationMin: 120 },
  { kind: 'task', category: 'casa', name: 'Cocinar', displayTitle: 'Cocinar', icon: '🍳', durationMin: 60 },
  { kind: 'task', category: 'casa', name: 'Hacer la compra', displayTitle: 'Compra', icon: '🛒', durationMin: 45 },
  { kind: 'task', category: 'casa', name: 'Recados', displayTitle: 'Recados', icon: '🛍️', durationMin: 45 },
  { kind: 'task', category: 'casa', name: 'Limpieza', displayTitle: 'Limpieza', icon: '🧽', durationMin: 30 },
  { kind: 'task', category: 'casa', name: 'Lavadora', displayTitle: 'Lavadora', icon: '🧺', durationMin: 15 },
  { kind: 'task', category: 'estudios', name: 'Estudiar', displayTitle: 'Estudiar', icon: '📖', durationMin: 25 },
  { kind: 'task', category: 'mascotas', name: 'Bañar a la mascota', displayTitle: 'Baño', icon: '🛁', durationMin: 30, needsCare: true },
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
export const ACTIVITY_ICONS = ['💼', '🩺', '📚', '🦮', '🥣', '🌿', '🤍', '🎾', '🐱', '🏡', '🌙', '🍳', '📖', '🛒', '🧽', '🧺', '🛁', '💻', '🎤', '🇬🇧', '🏋️', '🚗', '📞', '👥', '🏥', '💊', '✨'];

export const CATEGORIES: { id: Category; label: string; icon: string }[] = [
  { id: 'trabajo', label: 'Trabajo', icon: '💼' },
  { id: 'salud', label: 'Salud', icon: '🩺' },
  { id: 'mascotas', label: 'Mascotas', icon: '🐾' },
  { id: 'casa', label: 'Casa', icon: '🏠' },
  { id: 'estudios', label: 'Estudios', icon: '📚' },
  { id: 'ocio', label: 'Ocio', icon: '🎉' },
  { id: 'otros', label: 'Otros', icon: '✨' },
];

export const SHOP_SECTIONS = ['Fruta y verdura', 'Carne y pescado', 'Lácteos y huevos', 'Despensa', 'Panadería', 'Congelados', 'Bebidas', 'Limpieza', 'Higiene', 'Mascotas', 'Farmacia', 'Otros'];

const PRODUCT_SEEDS: [string, string][] = [
  ['Plátanos', 'Fruta y verdura'], ['Manzanas', 'Fruta y verdura'], ['Tomates', 'Fruta y verdura'], ['Cebollas', 'Fruta y verdura'], ['Patatas', 'Fruta y verdura'],
  ['Pollo', 'Carne y pescado'], ['Carne picada', 'Carne y pescado'], ['Salmón', 'Carne y pescado'],
  ['Leche', 'Lácteos y huevos'], ['Huevos', 'Lácteos y huevos'], ['Yogures', 'Lácteos y huevos'], ['Queso', 'Lácteos y huevos'],
  ['Arroz', 'Despensa'], ['Pasta', 'Despensa'], ['Aceite de oliva', 'Despensa'], ['Café', 'Despensa'],
  ['Pan', 'Panadería'], ['Agua', 'Bebidas'],
  ['Papel higiénico', 'Limpieza'], ['Detergente', 'Limpieza'], ['Lavavajillas', 'Limpieza'],
  ['Champú', 'Higiene'], ['Pasta de dientes', 'Higiene'],
  ['Pienso perro', 'Mascotas'], ['Comida gato', 'Mascotas'], ['Arena gato', 'Mascotas'], ['Bolsas para cacas', 'Mascotas'],
];

export function builtinProducts(householdId: string): Product[] {
  return PRODUCT_SEEDS.map(([name, category]) => ({ id: uid('prd'), householdId, name, category }));
}

export function defaultLists(householdId: string): ShoppingList[] {
  return [
    { id: uid('lst'), householdId, name: 'Supermercado', icon: '🛒', items: [], order: 0 },
    { id: uid('lst'), householdId, name: 'Farmacia', icon: '💊', items: [], order: 1 },
  ];
}
