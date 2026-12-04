import type { DateStr, ListItem, PriceRecord, ShoppingList, ShoppingTrip, TripItem, Unit } from './model';
import { uid } from './ids';

export const UNITS: Unit[] = ['ud', 'kg', 'g', 'l', 'ml', 'paq'];
export const UNIT_LABEL: Record<Unit, string> = { ud: 'ud', kg: 'kg', g: 'g', l: 'l', ml: 'ml', paq: 'paq.' };
/** Paso del botón +/− para cada unidad. */
export const UNIT_STEP: Record<Unit, number> = { ud: 1, kg: 0.5, g: 100, l: 0.5, ml: 250, paq: 1 };

export type BaseUnit = PriceRecord['baseUnit'];

/** Pasa g→kg y ml→l para poder comparar precios. */
export function toBase(amount: number, unit: Unit): { qty: number; base: BaseUnit } {
  if (unit === 'g') return { qty: amount / 1000, base: 'kg' };
  if (unit === 'ml') return { qty: amount / 1000, base: 'l' };
  return { qty: amount, base: unit };
}

export function unitPriceOf(price: number, amount: number, unit: Unit): { unitPrice: number; base: BaseUnit } {
  const { qty, base } = toBase(amount, unit);
  return { unitPrice: qty > 0 ? price / qty : price, base };
}

const money = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });
export const fmtMoney = (n: number) => money.format(n);
export const fmtUnitPrice = (n: number, base: BaseUnit) => `${money.format(n)}/${base === 'paq' ? 'paq.' : base}`;
export const fmtAmount = (amount: number, unit: Unit) =>
  `${Number.isInteger(amount) ? amount : amount.toLocaleString('es-ES', { maximumFractionDigits: 2 })} ${UNIT_LABEL[unit]}`;

const key = (s: string) => s.trim().toLowerCase();

/** Historial de un producto, del más reciente al más antiguo. */
export function historyOf(prices: PriceRecord[], product: string): PriceRecord[] {
  const k = key(product);
  return prices.filter((p) => key(p.product) === k).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export interface Reference {
  /** Último precio pagado en esta tienda. */
  lastHere?: PriceRecord;
  /** El precio por unidad más barato pagado en cualquier tienda. */
  best?: PriceRecord;
}

export function referenceFor(prices: PriceRecord[], product: string, store: string): Reference {
  const h = historyOf(prices, product);
  const lastHere = h.find((p) => key(p.store) === key(store));
  const base = lastHere?.baseUnit ?? h[0]?.baseUnit;
  const comparable = h.filter((p) => p.baseUnit === base);
  const best = comparable.reduce<PriceRecord | undefined>((m, p) => (!m || p.unitPrice < m.unitPrice ? p : m), undefined);
  return { lastHere, best };
}

/** Precio sugerido para la cantidad de hoy a partir del último pagado en esta tienda. */
export function suggestedPrice(ref: Reference, amount: number, unit: Unit): number | undefined {
  const r = ref.lastHere;
  if (!r) return undefined;
  const { qty, base } = toBase(amount, unit);
  if (base !== r.baseUnit) return undefined;
  return Math.round(r.unitPrice * qty * 100) / 100;
}

/** Cantidad por defecto de un elemento de la lista de tienda. */
export function itemAmount(i: ListItem): { amount: number; unit: Unit } {
  if (i.amount && i.unit) return { amount: i.amount, unit: i.unit };
  const n = parseFloat((i.qty ?? '').replace(',', '.'));
  return { amount: Number.isFinite(n) && n > 0 ? n : 1, unit: i.unit ?? 'ud' };
}

/** Crea una compra a partir de una lista de tienda. Por defecto no va nada marcado, salvo lo que quedó pendiente. */
export function newTrip(list: ShoppingList, date: DateStr, householdId: string, by?: string): ShoppingTrip {
  return {
    id: uid('trip'),
    householdId,
    listId: list.id,
    store: list.name,
    date,
    status: 'planned',
    createdBy: by,
    items: list.items.map<TripItem>((i) => ({
      id: uid('ti'),
      name: i.name,
      category: i.category,
      ...itemAmount(i),
      include: !!i.carry,
      bought: false,
      carried: !!i.carry,
    })),
  };
}

export interface Finished {
  trip: ShoppingTrip;
  prices: PriceRecord[];
  /** Lo que se iba a comprar y no se compró. */
  leftovers: TripItem[];
  total: number;
}

/** Cierra una compra: guarda los precios en el historial y devuelve lo que quedó sin comprar. */
export function finishTrip(trip: ShoppingTrip, today: DateStr, by?: string, now = new Date().toISOString()): Finished {
  const prices: PriceRecord[] = [];
  let total = 0;
  for (const i of trip.items) {
    if (!i.include || !i.bought || i.price === undefined || !(i.price >= 0)) continue;
    total += i.price;
    const { unitPrice, base } = unitPriceOf(i.price, i.amount, i.unit);
    prices.push({
      id: uid('pr'), householdId: trip.householdId, product: i.name, category: i.category, store: trip.store,
      date: trip.date <= today ? trip.date : today, price: i.price, amount: i.amount, unit: i.unit,
      unitPrice: Math.round(unitPrice * 1000) / 1000, baseUnit: base, tripId: trip.id, by,
    });
  }
  const leftovers = trip.items.filter((i) => i.include && !i.bought);
  return { trip: { ...trip, status: 'done', finishedAt: now, finishedBy: by }, prices, leftovers, total: Math.round(total * 100) / 100 };
}

/** Marca en la lista de tienda lo que quedó pendiente (y desmarca lo que sí se compró). */
export function carryLeftovers(list: ShoppingList, trip: ShoppingTrip, leftovers: TripItem[]): ShoppingList {
  const pending = new Set(leftovers.map((l) => key(l.name)));
  const bought = new Set(trip.items.filter((i) => i.include && i.bought).map((i) => key(i.name)));
  const items = list.items.map((i) => ({ ...i, carry: pending.has(key(i.name)) ? true : bought.has(key(i.name)) ? false : i.carry }));
  const known = new Set(list.items.map((i) => key(i.name)));
  for (const l of leftovers) {
    if (!known.has(key(l.name))) items.push({ id: uid('it'), name: l.name, category: l.category, amount: l.amount, unit: l.unit, checked: false, carry: true });
  }
  return { ...list, items };
}

/** Resumen por producto: último precio y el mejor. */
export function productSummary(prices: PriceRecord[], product: string) {
  const h = historyOf(prices, product);
  const last = h[0];
  const best = h.filter((p) => p.baseUnit === last?.baseUnit).reduce<PriceRecord | undefined>((m, p) => (!m || p.unitPrice < m.unitPrice ? p : m), undefined);
  return { count: h.length, last, best };
}

const UNIT_WORDS: Record<string, Unit> = {
  ud: 'ud', uds: 'ud', u: 'ud', unidad: 'ud', unidades: 'ud', x: 'ud',
  kg: 'kg', kilo: 'kg', kilos: 'kg', g: 'g', gr: 'g', gramos: 'g',
  l: 'l', litro: 'l', litros: 'l', ml: 'ml', paq: 'paq', paquete: 'paq', paquetes: 'paq', bote: 'paq', botes: 'paq', botella: 'ud', botellas: 'ud', lata: 'ud', latas: 'ud',
};

export interface ParsedLine { name: string; category: string; amount: number; unit: Unit }

/**
 * Convierte texto pegado en productos. Admite:
 *   "## Sección" o "Sección:" → cambia la sección de las líneas siguientes
 *   "Turrón 2", "Turrón x2", "2 Turrón", "Langostinos 1 kg", "1,5 kg Langostinos", "- Cava 3 botellas"
 */
export function parseList(text: string, defaultCategory = 'Otros'): ParsedLine[] {
  const out: ParsedLine[] = [];
  let category = defaultCategory;
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim().replace(/^[-*•·]\s*/, '').replace(/^\[\s?[xX ]?\s?\]\s*/, '');
    if (!line) continue;
    const header = /^#+\s*(.+)$/.exec(line) ?? /^([^\d:]+):\s*$/.exec(line);
    if (header) { category = header[1].trim(); continue; }
    let amount = 1;
    let unit: Unit = 'ud';
    const num = '(\\d+(?:[.,]\\d+)?)';
    const unitRe = `(${Object.keys(UNIT_WORDS).join('|')})\\.?`;
    let m = new RegExp(`^(.*?)\\s+(?:x\\s*)?${num}\\s*(?:${unitRe})?$`, 'i').exec(line);
    if (m && m[1].trim()) {
      amount = parseFloat(m[2].replace(',', '.'));
      unit = m[3] ? UNIT_WORDS[m[3].toLowerCase()] : 'ud';
      line = m[1].trim();
    } else if ((m = new RegExp(`^${num}\\s*(?:${unitRe})?\\s+(?:de\\s+)?(.+)$`, 'i').exec(line))) {
      amount = parseFloat(m[1].replace(',', '.'));
      unit = m[2] ? UNIT_WORDS[m[2].toLowerCase()] : 'ud';
      line = m[3].trim();
    }
    const name = line.charAt(0).toUpperCase() + line.slice(1);
    if (name) out.push({ name, category, amount: amount > 0 ? amount : 1, unit });
  }
  return out;
}
