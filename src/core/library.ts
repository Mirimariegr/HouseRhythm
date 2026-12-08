import type { Category, Household, Product, ShoppingList, Template } from './model';
import { uid } from './ids';

type Seed = Omit<Template, 'id' | 'householdId' | 'aliases' | 'travelBefore' | 'travelAfter' | 'needsCare'> &
  Partial<Pick<Template, 'aliases' | 'travelBefore' | 'travelAfter' | 'needsCare'>>;

/** Actividades predefinidas que recibe cada casa nueva. Se pueden editar o borrar. */
const SEEDS: Seed[] = [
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

export const MEMBER_COLORS = ['#8e5bb5', '#3d7ea6', '#d49a2a', '#2f8f83', '#c8553d', '#c2577f', '#7a9e3b', '#5b6b7a'];
export const PERSON_EMOJIS = ['👩', '👨', '🧑', '👧', '👦', '👵', '👴', '🧔', '👩‍🦱', '👨‍🦰'];
export const PET_EMOJIS = ['🐶', '🐕', '🐩', '🐱', '🐈', '🐰', '🐹', '🐦', '🐢', '🐠'];
export const ACTIVITY_ICONS = ['💼', '🩺', '📚', '🦮', '🥣', '🌿', '🤍', '🎾', '🐱', '🏡', '🌙', '🍳', '📖', '🛒', '🧽', '🧺', '🛁', '💻', '🎤', '🇬🇧', '🏋️', '🚗', '📞', '👥', '🏥', '💊', '✨', '🏃', '🇳🇴', '☕', '🧘', '🚴', '🏊', '🎵', '🎄', '🎉', '✈️', '🐕', '🧒', '🍽️', '📝'];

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

const ICON_WORDS: [RegExp, string][] = [
  [/corr|running|trote/i, '🏃'], [/gym|gimnas|pesas|crossfit/i, '🏋️'], [/yoga|pilates|estir/i, '🧘'], [/nada|piscina/i, '🏊'], [/bici|ciclis/i, '🚴'], [/deporte|entren/i, '💪'],
  [/ingl[eé]s|english/i, '🇬🇧'], [/noruego|norsk/i, '🇳🇴'], [/franc[eé]s/i, '🇫🇷'], [/alem[aá]n/i, '🇩🇪'], [/idioma|clase|curso|estudi/i, '📚'],
  [/toastmaster|charla|present/i, '🎤'], [/reuni[oó]n|meeting|llamada/i, '👥'], [/trabaj|turno|hospital|oficina|reliotek/i, '💼'],
  [/m[eé]dico|doctor|cita|dentista|fisio/i, '🩺'], [/veterin/i, '🏥'], [/paseo|pasear/i, '🦮'], [/comida|comer|almuerzo|cena|desayuno/i, '🍽️'],
  [/navidad|nochebuena|reyes/i, '🎄'], [/cumple|fiesta|celebra/i, '🎉'], [/compra|super|mercado/i, '🛒'], [/cocin/i, '🍳'],
  [/limpi|fregar|aspirar|ba[ñn]o/i, '🧽'], [/lavadora|ropa|tender|planchar/i, '🧺'], [/recado|banco|correos/i, '🛍️'], [/viaje|vuelo|aeropuerto/i, '✈️'],
  [/coche|itv|taller/i, '🚗'], [/m[uú]sica|guitarra|piano/i, '🎵'], [/leer|lectura|libro/i, '📖'], [/medita|descanso|siesta/i, '😌'],
];

/** Icono por defecto según el título (o el tipo): ayuda a reconocer cada cosa de un vistazo. */
export function defaultIcon(title: string, kind?: 'commitment' | 'routine' | 'task' | string): string {
  for (const [re, icon] of ICON_WORDS) if (re.test(title)) return icon;
  return kind === 'task' ? '✅' : '📌';
}
