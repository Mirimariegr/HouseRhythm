import { describe, expect, it } from 'vitest';
import { addToList, baseFoods, copyMenu, dayTotals, estimateKcal, fromOpenFoodFacts, itemFromFood, itemFromRecipe, mealsToConfirm, recipeNutrients, scaleItem, searchFoods, shoppingFromMeals } from '../src/core/food';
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
