import { describe, expect, it } from 'vitest';
import { carryLeftovers, finishTrip, historyOf, newTrip, referenceFor, suggestedPrice, toBase, unitPriceOf } from '../src/core/shopping';
import type { PriceRecord, ShoppingList } from '../src/core/model';

const list: ShoppingList = {
  id: 'l1', householdId: 'h', name: 'Kiwi', order: 0,
  items: [
    { id: 'a', name: 'Leche', category: 'Lácteos', amount: 2, unit: 'l', checked: false },
    { id: 'b', name: 'Pollo', category: 'Carne', amount: 500, unit: 'g', checked: false, carry: true },
    { id: 'c', name: 'Huevos', category: 'Lácteos', qty: '12', checked: false },
  ],
};
const pr = (over: Partial<PriceRecord>): PriceRecord => ({
  id: Math.random().toString(36), householdId: 'h', product: 'Leche', category: 'Lácteos', store: 'Kiwi', date: '2026-11-01',
  price: 2, amount: 2, unit: 'l', unitPrice: 1, baseUnit: 'l', ...over,
});

describe('compra', () => {
  it('pasa g y ml a kg y l y calcula el precio por unidad', () => {
    expect(toBase(500, 'g')).toEqual({ qty: 0.5, base: 'kg' });
    expect(unitPriceOf(3, 500, 'g')).toEqual({ unitPrice: 6, base: 'kg' });
    expect(unitPriceOf(2.4, 12, 'ud').unitPrice).toBeCloseTo(0.2);
  });

  it('una compra nueva parte de la lista: solo va marcado lo que quedó pendiente', () => {
    const t = newTrip(list, '2026-12-05', 'h');
    expect(t.store).toBe('Kiwi');
    expect(t.items.map((i) => [i.name, i.include, i.amount, i.unit])).toEqual([
      ['Leche', false, 2, 'l'], ['Pollo', true, 500, 'g'], ['Huevos', false, 12, 'ud'],
    ]);
  });

  it('al terminar guarda los precios en el historial y devuelve lo no comprado', () => {
    const t = newTrip(list, '2026-12-05', 'h');
    t.items[0] = { ...t.items[0], include: true, bought: true, price: 1.8 };
    t.items[1] = { ...t.items[1], include: true, bought: false };
    const f = finishTrip(t, '2026-12-05', 'mir');
    expect(f.trip.status).toBe('done');
    expect(f.total).toBe(1.8);
    expect(f.prices).toHaveLength(1);
    expect(f.prices[0]).toMatchObject({ product: 'Leche', store: 'Kiwi', unitPrice: 0.9, baseUnit: 'l', date: '2026-12-05' });
    expect(f.leftovers.map((l) => l.name)).toEqual(['Pollo']);
    const next = carryLeftovers(list, f.trip, f.leftovers);
    expect(next.items.find((i) => i.name === 'Pollo')?.carry).toBe(true);
  });

  it('referencia: último precio en esta tienda y el mejor en cualquiera', () => {
    const prices = [
      pr({ store: 'Kiwi', date: '2026-11-01', unitPrice: 1.1 }),
      pr({ store: 'Kiwi', date: '2026-11-20', unitPrice: 1.2, price: 2.4 }),
      pr({ store: 'Normal', date: '2026-11-10', unitPrice: 0.95 }),
    ];
    const ref = referenceFor(prices, 'leche', 'kiwi');
    expect(ref.lastHere?.date).toBe('2026-11-20');
    expect(ref.best?.store).toBe('Normal');
    expect(suggestedPrice(ref, 1, 'l')).toBe(1.2);
    expect(historyOf(prices, 'LECHE').map((p) => p.date)).toEqual(['2026-11-20', '2026-11-10', '2026-11-01']);
  });
});

import { parseList } from '../src/core/shopping';

describe('pegar una lista', () => {
  it('entiende secciones, cantidades y unidades en varios formatos', () => {
    const r = parseList(`## Dulces
- Turrón de Jijona 2
- 3 Polvorones
Mazapán x2
## Mar
Langostinos 1 kg
1,5 kg de gambas
Bebidas:
Cava 3 botellas
Uvas 12 ud`);
    expect(r).toEqual([
      { name: 'Turrón de Jijona', category: 'Dulces', amount: 2, unit: 'ud' },
      { name: 'Polvorones', category: 'Dulces', amount: 3, unit: 'ud' },
      { name: 'Mazapán', category: 'Dulces', amount: 2, unit: 'ud' },
      { name: 'Langostinos', category: 'Mar', amount: 1, unit: 'kg' },
      { name: 'Gambas', category: 'Mar', amount: 1.5, unit: 'kg' },
      { name: 'Cava', category: 'Bebidas', amount: 3, unit: 'ud' },
      { name: 'Uvas', category: 'Bebidas', amount: 12, unit: 'ud' },
    ]);
  });
});
