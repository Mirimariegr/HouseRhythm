import type { DateStr, Food, HouseData, Id, Ingredient, ListItem, Meal, MealItem, MealSlot, Recipe, ShoppingList, Unit } from './model';
import { FOOD_BASE } from './foodBase';
import { addDays } from './time';
import { uid } from './ids';

export const SLOTS: { id: MealSlot; label: string; icon: string; /** A partir de esta hora (min) se pregunta si se comió. */ after: number }[] = [
  { id: 'desayuno', label: 'Desayuno', icon: '☕', after: 10 * 60 },
  { id: 'comida', label: 'Comida', icon: '🍽️', after: 15 * 60 + 30 },
  { id: 'merienda', label: 'Merienda', icon: '🍎', after: 18 * 60 + 30 },
  { id: 'cena', label: 'Cena', icon: '🌙', after: 22 * 60 },
  { id: 'picoteo', label: 'Picoteo', icon: '🥨', after: 24 * 60 },
];

export const norm = (s: string) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '-');
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Alimentos básicos de la app como Food (no se guardan hasta que se usan). */
export function baseFoods(householdId: Id): Food[] {
  return FOOD_BASE.map(([name, kcal, protein, carbs, fat, per, portion, portionName, category]) => ({
    id: `base-${slug(name)}`, householdId, name, kcal, protein, carbs, fat, per, portion, portionName, category, source: 'base',
  }));
}

/** Todos los alimentos que conoce la casa: los suyos primero y luego los básicos (sin repetir nombre). */
export function allFoods(data: Pick<HouseData, 'household' | 'foods'>): Food[] {
  const own = data.foods ?? [];
  const names = new Set(own.map((f) => norm(f.name)));
  return [...own, ...baseFoods(data.household.id).filter((f) => !names.has(norm(f.name)))];
}

/** Busca por palabras (todas tienen que aparecer). Los que empiezan igual van antes. */
export function searchFoods(foods: Food[], q: string, limit = 30): Food[] {
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return foods.slice(0, limit);
  const hit = foods.filter((f) => { const t = norm(`${f.name} ${f.brand ?? ''}`); return words.every((w) => t.includes(w)); });
  const first = norm(q);
  return hit.sort((a, b) => Number(norm(b.name).startsWith(first)) - Number(norm(a.name).startsWith(first)) || a.name.length - b.name.length).slice(0, limit);
}

/** Factor sobre los valores del alimento (por 100 g/ml, o por unidad). */
function factor(food: Pick<Food, 'per'>, amount: number): number {
  return food.per === 'ud' ? amount : amount / 100;
}

/** Nutrientes de una cantidad de alimento. */
export function nutrientsOf(food: Food, amount: number) {
  const k = factor(food, amount);
  return {
    kcal: Math.round(food.kcal * k),
    protein: food.protein != null ? r1(food.protein * k) : undefined,
    carbs: food.carbs != null ? r1(food.carbs * k) : undefined,
    fat: food.fat != null ? r1(food.fat * k) : undefined,
  };
}

export function itemFromFood(food: Food, amount: number): MealItem {
  return { id: uid('mi'), foodId: food.id, name: food.brand ? `${food.name} (${food.brand})` : food.name, amount, unit: food.per, ...nutrientsOf(food, amount) };
}

/** Kcal y macros por ración de una receta (a partir de sus ingredientes, o lo puesto a mano). */
export function recipeNutrients(recipe: Recipe, foods: Food[]) {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const byName = new Map(foods.map((f) => [norm(f.name), f]));
  let kcal = 0, protein = 0, carbs = 0, fat = 0, known = 0;
  for (const ing of recipe.ingredients) {
    const f = (ing.foodId && byId.get(ing.foodId)) || byName.get(norm(ing.name));
    if (!f) continue;
    // «2 zanahorias» con datos por 100 g: se usa la ración típica como peso de una unidad.
    const amount = ing.unit === 'ud' && f.per !== 'ud' ? ing.amount * (f.portion ?? 100) : ing.unit !== 'ud' && f.per === 'ud' ? ing.amount / (f.portion && f.portion > 1 ? f.portion : 50) : ing.amount;
    const n = nutrientsOf(f, amount);
    kcal += n.kcal; protein += n.protein ?? 0; carbs += n.carbs ?? 0; fat += n.fat ?? 0; known++;
  }
  const s = Math.max(1, recipe.servings);
  if (!known && recipe.kcalManual != null) return { kcal: Math.round(recipe.kcalManual), complete: true };
  return {
    kcal: Math.round(kcal / s), protein: r1(protein / s), carbs: r1(carbs / s), fat: r1(fat / s),
    /** Todos los ingredientes tienen datos. */
    complete: known === recipe.ingredients.length && known > 0,
  };
}

export function itemFromRecipe(recipe: Recipe, foods: Food[], servings = 1): MealItem {
  const n = recipeNutrients(recipe, foods);
  return {
    id: uid('mi'), recipeId: recipe.id, name: recipe.name, icon: recipe.icon, amount: servings, unit: 'ración',
    kcal: Math.round(n.kcal * servings),
    protein: n.protein != null ? r1(n.protein * servings) : undefined,
    carbs: n.carbs != null ? r1(n.carbs * servings) : undefined,
    fat: n.fat != null ? r1(n.fat * servings) : undefined,
  };
}

/** Cambia la cantidad de un elemento y recalcula sus nutrientes en proporción. */
export function scaleItem(item: MealItem, amount: number): MealItem {
  const k = item.amount > 0 ? amount / item.amount : 0;
  const sc = (v?: number) => (v != null ? r1(v * k) : undefined);
  return { ...item, amount, kcal: Math.round(item.kcal * k), protein: sc(item.protein), carbs: sc(item.carbs), fat: sc(item.fat) };
}

export interface Totals { kcal: number; protein: number; carbs: number; fat: number }
const zero = (): Totals => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
function addItems(t: Totals, items: MealItem[]) {
  for (const i of items) { t.kcal += i.kcal; t.protein += i.protein ?? 0; t.carbs += i.carbs ?? 0; t.fat += i.fat ?? 0; }
}

/** Comidas de una persona un día (del menú o apuntadas). */
export function mealsFor(meals: Meal[], memberId: Id, date: DateStr): Meal[] {
  return meals.filter((m) => m.date === date && m.memberIds.includes(memberId));
}

/**
 * Totales del día: «comido» = lo marcado ✓ + lo apuntado fuera del menú;
 * «previsto» = todo el menú del día menos lo que se saltó.
 */
export function dayTotals(meals: Meal[], memberId: Id, date: DateStr): { eaten: Totals; planned: Totals } {
  const eaten = zero();
  const planned = zero();
  for (const m of mealsFor(meals, memberId, date)) {
    const st = m.eaten?.[memberId];
    if (st === 'no') continue;
    addItems(planned, m.items);
    if (st === 'yes' || !m.planned) addItems(eaten, m.items);
  }
  const round = (t: Totals) => ({ kcal: Math.round(t.kcal), protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat) });
  return { eaten: round(eaten), planned: round(planned) };
}

/** Media de kcal comidas en los días de la semana con algo apuntado. */
export function weekAverage(meals: Meal[], memberId: Id, weekStart: DateStr): { avg: number; days: number } {
  let sum = 0, days = 0;
  for (let i = 0; i < 7; i++) {
    const k = dayTotals(meals, memberId, addDays(weekStart, i)).eaten.kcal;
    if (k > 0) { sum += k; days++; }
  }
  return { avg: days ? Math.round(sum / days) : 0, days };
}

export interface ShopLine { name: string; category: string; amount: number; unit: Unit }

/** Ingredientes del menú entre dos fechas (incluidas), sumados para todas las personas que comen. */
export function shoppingFromMeals(data: Pick<HouseData, 'household' | 'foods' | 'recipes'>, meals: Meal[], from: DateStr, to: DateStr): ShopLine[] {
  const foods = allFoods(data);
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const foodByName = new Map(foods.map((f) => [norm(f.name), f]));
  const recipes = new Map((data.recipes ?? []).map((r) => [r.id, r]));
  const acc = new Map<string, { name: string; category: string; amount: number; unit: 'g' | 'ml' | 'ud' }>();
  const push = (name: string, amount: number, unit: 'g' | 'ml' | 'ud', category?: string) => {
    if (!(amount > 0)) return;
    const key = `${norm(name)}|${unit}`;
    const cur = acc.get(key);
    const cat = category ?? foodByName.get(norm(name))?.category ?? 'Otros';
    if (cur) cur.amount += amount;
    else acc.set(key, { name, category: cat, amount, unit });
  };
  for (const m of meals) {
    if (!m.planned || m.date < from || m.date > to) continue;
    const people = Math.max(1, m.memberIds.length);
    for (const it of m.items) {
      if (it.recipeId) {
        const r = recipes.get(it.recipeId);
        if (!r) continue;
        const k = (it.amount * people) / Math.max(1, r.servings);
        for (const ing of r.ingredients) {
          const f = ing.foodId ? foodById.get(ing.foodId) : undefined;
          push(f?.name ?? ing.name, ing.amount * k, ing.unit, ing.category ?? f?.category);
        }
      } else if (it.unit !== 'ración') {
        const f = it.foodId ? foodById.get(it.foodId) : undefined;
        push(f?.name ?? it.name, it.amount * people, it.unit, f?.category);
      }
    }
  }
  return [...acc.values()].map((l) => toShopUnit(l)).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** g → kg y ml → l a partir de 1000; cantidades redondeadas para comprar. */
function toShopUnit(l: { name: string; category: string; amount: number; unit: 'g' | 'ml' | 'ud' }): ShopLine {
  if (l.unit === 'ud') return { name: l.name, category: l.category, amount: Math.ceil(l.amount - 0.01), unit: 'ud' };
  if (l.amount >= 1000) return { name: l.name, category: l.category, amount: Math.ceil(l.amount / 100) / 10, unit: l.unit === 'g' ? 'kg' : 'l' };
  const step = l.amount >= 200 ? 50 : 10;
  return { name: l.name, category: l.category, amount: Math.ceil(l.amount / step) * step, unit: l.unit };
}

/** Mete las líneas en una lista: si ya está sin tachar, se suma (misma unidad); si no, se añade. */
export function addToList(list: ShoppingList, lines: ShopLine[], by?: Id): { list: ShoppingList; added: number; merged: number } {
  const items: ListItem[] = list.items.map((i) => ({ ...i }));
  let added = 0, merged = 0;
  for (const l of lines) {
    const ex = items.find((i) => norm(i.name) === norm(l.name));
    if (ex && !ex.checked && ex.unit === l.unit && ex.amount != null) {
      ex.amount = Math.round((ex.amount + l.amount) * 100) / 100;
      merged++;
    } else if (ex) {
      Object.assign(ex, { checked: false, amount: l.amount, unit: l.unit, qty: undefined });
      merged++;
    } else {
      items.push({ id: uid('it'), name: l.name, category: l.category, amount: l.amount, unit: l.unit, checked: false, addedBy: by });
      added++;
    }
  }
  return { list: { ...list, items }, added, merged };
}

/** Copia el menú de una semana a otra (solo lo del menú, sin marcas de ✓). */
export function copyMenu(meals: Meal[], fromWeek: DateStr, toWeek: DateStr): Meal[] {
  const out: Meal[] = [];
  for (let i = 0; i < 7; i++) {
    const src = addDays(fromWeek, i);
    for (const m of meals.filter((x) => x.planned && x.date === src)) {
      out.push({ ...m, id: uid('meal'), date: addDays(toWeek, i), eaten: undefined, shopped: undefined, items: m.items.map((it) => ({ ...it, id: uid('mi') })) });
    }
  }
  return out;
}

/** Comidas del menú de hoy ya pasadas y sin marcar, para preguntar «¿Lo has comido?». */
export function mealsToConfirm(meals: Meal[], memberId: Id, date: DateStr, nowMin: number): Meal[] {
  const after = new Map(SLOTS.map((s) => [s.id, s.after]));
  return mealsFor(meals, memberId, date)
    .filter((m) => m.planned && !m.eaten?.[memberId] && m.items.length > 0 && (after.get(m.slot) ?? 1440) <= nowMin)
    .sort((a, b) => SLOTS.findIndex((s) => s.id === a.slot) - SLOTS.findIndex((s) => s.id === b.slot));
}

/** Ingrediente nuevo a partir de un alimento. */
export function ingredientFrom(food: Food, amount?: number): Ingredient {
  return { id: uid('ing'), foodId: food.id, name: food.name, amount: amount ?? food.portion ?? 100, unit: food.per, category: food.category };
}

/** Kcal por día aproximadas para mantener el peso (Mifflin-St Jeor × actividad). */
export function estimateKcal(p: { sex: 'f' | 'm'; age: number; heightCm: number; weightKg: number; activity: number }): number {
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'm' ? 5 : -161);
  return Math.round((bmr * p.activity) / 10) * 10;
}

/** Producto de Open Food Facts → alimento de la casa. */
export function fromOpenFoodFacts(p: {
  code?: string; product_name?: string; product_name_es?: string; brands?: string; serving_quantity?: number | string; serving_size?: string;
  nutriments?: Record<string, number | string | undefined>; quantity?: string;
}, householdId: Id): Food | null {
  const n = p.nutriments ?? {};
  const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  let kcal = num(n['energy-kcal_100g']);
  if (!Number.isFinite(kcal)) { const kj = num(n['energy_100g']); if (Number.isFinite(kj)) kcal = kj / 4.184; }
  const name = (p.product_name_es || p.product_name || '').trim();
  if (!name || !Number.isFinite(kcal)) return null;
  const liquid = /\b(ml|cl|l)\b/i.test(p.quantity ?? '') || /\bml\b/i.test(p.serving_size ?? '');
  const opt = (k: string) => { const v = num(n[k]); return Number.isFinite(v) ? r1(v) : undefined; };
  const portion = num(p.serving_quantity);
  return {
    id: p.code ? `off-${p.code}` : uid('food'), householdId, name, brand: p.brands?.split(',')[0]?.trim() || undefined,
    kcal: Math.round(kcal), protein: opt('proteins_100g'), carbs: opt('carbohydrates_100g'), fat: opt('fat_100g'),
    per: liquid ? 'ml' : 'g', portion: Number.isFinite(portion) && portion > 0 ? portion : undefined, portionName: p.serving_size || undefined,
    barcode: p.code, category: 'Otros', source: 'off',
  };
}

/** Objetivo diario de kcal: el del plan de la casa o, si no hay, el privado de la persona. */
export function kcalTargetOf(data: Pick<HouseData, 'members' | 'body'>, memberId: Id): number | undefined {
  const m = data.members.find((x) => x.id === memberId);
  return m?.diet?.kcal ?? (data.body ?? []).find((b) => b.kind === 'goal' && b.memberId === memberId)?.kcalTarget;
}

export interface MenuWarning {
  date: DateStr;
  memberId: Id;
  kind: 'low' | 'high' | 'protein';
  planned: number;
  target: number;
  /** kcal (o g de proteína) que faltan (+) o sobran (−). */
  gap: number;
  text: string;
}

/**
 * Avisos del menú: días con desayuno, comida y cena que se quedan cortos (<85 %), días que se pasan (>115 %)
 * del objetivo de cada persona, o con poca proteína (<80 %). Solo desde «from».
 */
export function menuWarnings(data: Pick<HouseData, 'members' | 'body' | 'meals'>, weekStart: DateStr, from: DateStr): MenuWarning[] {
  const out: MenuWarning[] = [];
  const meals = data.meals ?? [];
  for (const m of data.members) {
    if (m.kind !== 'person' || m.inactive) continue;
    const target = kcalTargetOf(data, m.id);
    for (let i = 0; i < 7; i++) {
      const date = addDays(weekStart, i);
      if (date < from) continue;
      const day = mealsFor(meals, m.id, date).filter((x) => x.planned && x.eaten?.[m.id] !== 'no');
      if (!day.length) continue;
      const t = dayTotals(meals, m.id, date).planned;
      // «Faltan» solo cuando el día ya está planificado (desayuno, comida y cena): si no, es que aún no se ha rellenado.
      const full = ['desayuno', 'comida', 'cena'].every((s) => day.some((x) => x.slot === s));
      if (target) {
        if (full && t.kcal < target * 0.85) out.push({ date, memberId: m.id, kind: 'low', planned: t.kcal, target, gap: target - t.kcal, text: `faltan unas ${Math.round((target - t.kcal) / 10) * 10} kcal` });
        else if (t.kcal > target * 1.15) out.push({ date, memberId: m.id, kind: 'high', planned: t.kcal, target, gap: target - t.kcal, text: `se pasa unas ${Math.round((t.kcal - target) / 10) * 10} kcal` });
      }
      const p = m.diet?.protein;
      if (p && full && t.protein < p * 0.8) out.push({ date, memberId: m.id, kind: 'protein', planned: t.protein, target: p, gap: p - t.protein, text: `poca proteína (${t.protein} de ${p} g)` });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Lo que el organizador sabe para proponer comidas de la semana. */
export function menuContext(data: Pick<HouseData, 'household' | 'members' | 'body' | 'meals' | 'recipes' | 'foods'>, weekStart: DateStr, today: DateStr) {
  const meals = data.meals ?? [];
  const people = data.members.filter((m) => m.kind === 'person' && !m.inactive);
  const foods = allFoods(data);
  return {
    today,
    weekStart,
    people: people.map((m) => ({
      id: m.id, name: m.name, diet: { ...(m.diet ?? {}), kcal: kcalTargetOf(data, m.id) ?? null },
      away: Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((d) => (m.absences ?? []).some((a) => a.from <= d && d <= a.to)),
    })),
    week: Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((date) => ({
      date,
      meals: meals.filter((m) => m.planned && m.date === date).map((m) => ({ slot: m.slot, memberIds: m.memberIds, items: m.items.map((i) => `${i.name} (${i.amount} ${i.unit}, ${i.kcal} kcal)`) })),
      kcalByPerson: Object.fromEntries(people.map((p) => [p.id, dayTotals(meals, p.id, date).planned.kcal])),
    })),
    warnings: menuWarnings(data, weekStart, today).map((w) => ({ date: w.date, memberId: w.memberId, text: w.text })),
    recipes: (data.recipes ?? []).map((r) => ({ id: r.id, name: r.name, kcalPerServing: recipeNutrients(r, foods).kcal })),
  };
}

/** Comida propuesta por el organizador (una cosa en una comida). */
export interface ProposedMeal {
  date: DateStr;
  slot: MealSlot;
  memberIds: Id[];
  recipeId: Id | null;
  name: string;
  icon: string | null;
  amount: number;
  unit: MealItem['unit'];
  kcal: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  reason: string;
}

/** Mete las propuestas elegidas en el menú (juntándolas con la comida que ya hay para esas personas). */
export function applyMenuProposals(data: Pick<HouseData, 'household' | 'members' | 'meals' | 'recipes' | 'foods'>, picks: ProposedMeal[]): Meal[] {
  const ids = new Set(data.members.map((m) => m.id));
  const recipes = new Map((data.recipes ?? []).map((r) => [r.id, r]));
  const changed = new Map<Id, Meal>();
  const all = [...(data.meals ?? [])];
  for (const p of picks) {
    const who = p.memberIds.filter((id) => ids.has(id));
    if (!who.length || !(p.amount > 0)) continue;
    const r = p.recipeId ? recipes.get(p.recipeId) : undefined;
    const item: MealItem = r
      ? itemFromRecipe(r, allFoods(data), p.amount)
      : { id: uid('mi'), name: p.name, icon: p.icon ?? undefined, amount: p.amount, unit: p.unit, kcal: Math.max(0, Math.round(p.kcal)), protein: p.protein ?? undefined, carbs: p.carbs ?? undefined, fat: p.fat ?? undefined };
    const key = [...who].sort().join(',');
    const ex = all.find((m) => m.planned && m.date === p.date && m.slot === p.slot && [...m.memberIds].sort().join(',') === key);
    if (ex) {
      const next = { ...ex, items: [...ex.items, item] };
      all[all.indexOf(ex)] = next;
      changed.set(next.id, next);
    } else {
      const m: Meal = { id: uid('meal'), householdId: data.household.id, date: p.date, slot: p.slot, memberIds: who, items: [item], planned: true };
      all.push(m);
      changed.set(m.id, m);
    }
  }
  return [...changed.values()];
}

export interface MacroTargets { kcal: number; protein: number; carbs: number; fat: number; estimated: boolean }

/**
 * Objetivo de macros de una persona: los de su plan si los tiene; si solo hay kcal,
 * un reparto orientativo (20 % proteína, 50 % hidratos, 30 % grasa).
 */
export function macroTargets(data: Pick<HouseData, 'members' | 'body'>, memberId: Id): MacroTargets | undefined {
  const kcal = kcalTargetOf(data, memberId);
  if (!kcal) return undefined;
  const d = data.members.find((m) => m.id === memberId)?.diet;
  return {
    kcal,
    protein: d?.protein ?? Math.round((kcal * 0.2) / 4),
    carbs: d?.carbs ?? Math.round((kcal * 0.5) / 4),
    fat: d?.fat ?? Math.round((kcal * 0.3) / 9),
    estimated: !(d?.protein && d?.carbs && d?.fat),
  };
}

/** Suma de kcal y macros de una lista de platos o alimentos. */
export function sumItems(items: Pick<MealItem, 'kcal' | 'protein' | 'carbs' | 'fat'>[]): Totals {
  const t = zero();
  addItems(t, items as MealItem[]);
  return { kcal: Math.round(t.kcal), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat) };
}

/** Reparto de las kcal entre proteína, hidratos y grasa (en %). */
export function macroSplit(t: Pick<Totals, 'protein' | 'carbs' | 'fat'>) {
  const p = t.protein * 4, c = t.carbs * 4, f = t.fat * 9;
  const all = p + c + f;
  if (!all) return { protein: 0, carbs: 0, fat: 0 };
  return { protein: Math.round((p / all) * 100), carbs: Math.round((c / all) * 100), fat: Math.round((f / all) * 100) };
}
