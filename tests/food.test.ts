import { describe, expect, it } from 'vitest';
import { addToList, applyMenuProposals, baseFoods, menuWarnings, copyMenu, dayTotals, estimateKcal, fromOpenFoodFacts, itemFromFood, itemFromRecipe, mealsToConfirm, recipeNutrients, scaleItem, searchFoods, shoppingFromMeals } from '../src/core/food';
import type { Meal, Recipe, ShoppingList } from '../src/core/model';

const H = 'h1';
const foods = baseFoods(H);
const f = (name: string) => foods.find((x) => x.name === name)!;
const data = { household: { id: H, name: 'x', timezone: 'Europe/Oslo', weekStartsOn: 1, bufferMin: 0 }, foods: [], recipes: [] as Recipe[] };

describe('comida', () => {
  it('busca alimentos básicos sin tildes', () => {
    expect(searchFoods(foods, 'platano')[0].name).toBe('Plátano');
    expect(searchFoods(foods, 'leche semi')[0].name).toBe('Leche semidesnatada');
  });

  it('calcula kcal por cantidad y por unidad', () => {
    expect(itemFromFood(f('Plátano'), 120).kcal).toBe(107);
    expect(itemFromFood(f('Huevo'), 2).kcal).toBe(144);
    expect(scaleItem(itemFromFood(f('Plátano'), 100), 200).kcal).toBe(178);
  });

  it('receta: kcal por ración y compra para quienes comen', () => {
    const lentejas: Recipe = {
      id: 'r1', householdId: H, name: 'Lentejas', servings: 4,
      ingredients: [
        { id: 'i1', foodId: f('Lentejas (crudas)').id, name: 'Lentejas (crudas)', amount: 300, unit: 'g' },
        { id: 'i2', name: 'Zanahoria', amount: 2, unit: 'ud', category: 'Fruta y verdura' },
      ],
    };
    const n = recipeNutrients(lentejas, foods);
    expect(n.kcal).toBe(266); // (300 g × 3,36 + 2 zanahorias de 70 g) / 4
    const meals: Meal[] = [
      { id: 'm1', householdId: H, date: '2026-12-14', slot: 'comida', memberIds: ['a', 'b'], planned: true, items: [itemFromRecipe(lentejas, foods)] },
      { id: 'm2', householdId: H, date: '2026-12-15', slot: 'desayuno', memberIds: ['a'], planned: true, items: [itemFromFood(f('Leche entera'), 250)] },
      { id: 'm3', householdId: H, date: '2026-12-16', slot: 'desayuno', memberIds: ['a'], planned: true, items: [itemFromFood(f('Leche entera'), 900)] },
    ];
    const lines = shoppingFromMeals({ ...data, recipes: [lentejas] }, meals, '2026-12-14', '2026-12-20');
    expect(lines).toContainEqual({ name: 'Lentejas (crudas)', category: 'Despensa', amount: 150, unit: 'g' });
    expect(lines).toContainEqual({ name: 'Zanahoria', category: 'Fruta y verdura', amount: 1, unit: 'ud' });
    expect(lines).toContainEqual({ name: 'Leche entera', category: 'Lácteos y huevos', amount: 1.2, unit: 'l' });
  });

  it('totales: comido = ✓ + fuera de menú; lo saltado no cuenta', () => {
    const meals: Meal[] = [
      { id: 'm1', householdId: H, date: 'd', slot: 'desayuno', memberIds: ['a'], planned: true, items: [itemFromFood(f('Plátano'), 100)], eaten: { a: 'yes' } },
      { id: 'm2', householdId: H, date: 'd', slot: 'comida', memberIds: ['a'], planned: true, items: [itemFromFood(f('Arroz cocido'), 200)] },
      { id: 'm3', householdId: H, date: 'd', slot: 'cena', memberIds: ['a'], planned: true, items: [itemFromFood(f('Salmón'), 100)], eaten: { a: 'no' } },
      { id: 'm4', householdId: H, date: 'd', slot: 'picoteo', memberIds: ['a'], planned: false, items: [itemFromFood(f('Almendras'), 30)] },
    ];
    const t = dayTotals(meals, 'a', 'd');
    expect(t.eaten.kcal).toBe(89 + 174);
    expect(t.planned.kcal).toBe(89 + 260 + 174);
    expect(mealsToConfirm(meals, 'a', 'd', 16 * 60).map((m) => m.id)).toEqual(['m2']);
  });

  it('añade a la lista sumando lo que ya estaba', () => {
    const list: ShoppingList = { id: 'l', householdId: H, name: 'Súper', items: [{ id: 'x', name: 'Leche entera', category: 'Lácteos y huevos', amount: 1, unit: 'l', checked: false }], order: 0 };
    const r = addToList(list, [{ name: 'leche entera', category: 'Lácteos y huevos', amount: 1.2, unit: 'l' }, { name: 'Pan', category: 'Panadería', amount: 1, unit: 'ud' }]);
    expect(r.added).toBe(1);
    expect(r.merged).toBe(1);
    expect(r.list.items[0].amount).toBe(2.2);
  });

  it('copia el menú a la semana siguiente sin las marcas', () => {
    const meals: Meal[] = [{ id: 'm1', householdId: H, date: '2026-12-08', slot: 'cena', memberIds: ['a'], planned: true, items: [], eaten: { a: 'yes' } }];
    const c = copyMenu(meals, '2026-12-07', '2026-12-14');
    expect(c[0].date).toBe('2026-12-15');
    expect(c[0].eaten).toBeUndefined();
  });

  it('Open Food Facts y estimación de kcal', () => {
    const food = fromOpenFoodFacts({ code: '123', product_name: 'Yogur', brands: 'Marca, Otra', nutriments: { 'energy-kcal_100g': 60, proteins_100g: 4 }, serving_quantity: 125 }, H)!;
    expect(food).toMatchObject({ id: 'off-123', name: 'Yogur', brand: 'Marca', kcal: 60, protein: 4, per: 'g', portion: 125 });
    expect(fromOpenFoodFacts({ product_name: 'Sin datos' }, H)).toBeNull();
    expect(estimateKcal({ sex: 'f', age: 35, heightCm: 165, weightKg: 65, activity: 1.375 })).toBe(1850);
  });
});

describe('planes y organizador de comidas', () => {
  const members = [
    { id: 'a', householdId: H, name: 'A', kind: 'person' as const, color: '#000', isPriority: false, canCare: true, order: 0, diet: { kcal: 2000, protein: 100 } },
    { id: 'b', householdId: H, name: 'B', kind: 'person' as const, color: '#000', isPriority: false, canCare: true, order: 1 },
  ];
  it('avisa si faltan kcal o proteína en días con menú', () => {
    const meals: Meal[] = (['desayuno', 'comida', 'cena'] as const).map((slot) => ({ id: slot, householdId: H, date: '2026-12-10', slot, memberIds: ['a', 'b'], planned: true, items: [itemFromFood(f('Arroz cocido'), 100)] }));
    meals.push({ id: 'x', householdId: H, date: '2026-12-11', slot: 'cena', memberIds: ['a'], planned: true, items: [itemFromFood(f('Pan de barra'), 50)] });
    const body = [{ id: 'g', householdId: H, memberId: 'b', kind: 'goal' as const, date: 'x', kcalTarget: 300 }];
    const w = menuWarnings({ members, body, meals }, '2026-12-07', '2026-12-09');
    expect(w.map((x) => `${x.memberId} ${x.kind}`)).toEqual(['a low', 'a protein', 'b high']);
    expect(menuWarnings({ members, body, meals }, '2026-12-07', '2026-12-11')).toEqual([]); // solo la cena: aún no se avisa
  });
  it('mete las propuestas en el menú, juntando con lo que ya hay', () => {
    const meals: Meal[] = [{ id: 'm', householdId: H, date: '2026-12-10', slot: 'cena', memberIds: ['a'], planned: true, items: [] }];
    const out = applyMenuProposals({ household: data.household, members, meals, recipes: [], foods: [] }, [
      { date: '2026-12-10', slot: 'cena', memberIds: ['a'], recipeId: null, name: 'Tortilla', icon: '🍳', amount: 1, unit: 'ración', kcal: 350, protein: 20, carbs: 10, fat: 25, reason: '' },
      { date: '2026-12-10', slot: 'cena', memberIds: ['a', 'zz'], recipeId: null, name: 'Yogur', icon: null, amount: 125, unit: 'g', kcal: 76, protein: null, carbs: null, fat: null, reason: '' },
      { date: '2026-12-11', slot: 'comida', memberIds: ['a', 'b'], recipeId: null, name: 'Paella', icon: null, amount: 1, unit: 'ración', kcal: 600, protein: null, carbs: null, fat: null, reason: '' },
    ]);
    expect(out).toHaveLength(2);
    expect(out.find((m) => m.id === 'm')!.items.map((i) => i.name)).toEqual(['Tortilla', 'Yogur']);
    expect(out.find((m) => m.id !== 'm')!.memberIds).toEqual(['a', 'b']);
  });
});

import { macroSplit, macroTargets, sumItems } from '../src/core/food';
describe('macros', () => {
  it('objetivos del plan o reparto orientativo', () => {
    const base = { body: [], members: [{ id: 'a', diet: { kcal: 2000 } }, { id: 'b', diet: { kcal: 1800, protein: 120, carbs: 150, fat: 60 } }] } as never;
    expect(macroTargets(base, 'a')).toEqual({ kcal: 2000, protein: 100, carbs: 250, fat: 67, estimated: true });
    expect(macroTargets(base, 'b')?.estimated).toBe(false);
    expect(macroTargets(base, 'x')).toBeUndefined();
  });
  it('suma y reparto', () => {
    const t = sumItems([{ kcal: 100, protein: 10, carbs: 10 }, { kcal: 90, fat: 10 }]);
    expect(t).toEqual({ kcal: 190, protein: 10, carbs: 10, fat: 10 });
    expect(macroSplit(t)).toEqual({ protein: 24, carbs: 24, fat: 53 });
  });
});
