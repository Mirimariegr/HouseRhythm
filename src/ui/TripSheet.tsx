import { useMemo, useState } from 'react';
import type { HouseData, PriceRecord, ShoppingList, ShoppingTrip, Task, TripItem } from '../core/model';
import { uid } from '../core/ids';
import { SHOP_SECTIONS } from '../core/library';
import { carryLeftovers, finishTrip, fmtAmount, fmtMoney, fmtUnitPrice, referenceFor, suggestedPrice, unitPriceOf } from '../core/shopping';
import { dayLabel, shortDate, t, t as tx } from '../i18n';
import { upsert, removeMany } from '../store';
import { ConfirmButton, Segmented, Sheet } from './controls';
import { Icon } from './icons';
import { AmountInput } from './shopParts';

const groupByCat = <T extends { category: string }>(items: T[]) => {
  const m = new Map<string, T[]>();
  for (const i of items) m.set(i.category, [...(m.get(i.category) ?? []), i]);
  const order = (k: string) => (SHOP_SECTIONS.indexOf(k) + 100) % 100;
  return [...m.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]));
};

export function TripSheet({ tripId, data, today, meId, onClose }: { tripId: string | null; data: HouseData; today: string; meId: string | null; onClose: () => void }) {
  const trip = data.trips.find((t) => t.id === tripId);
  return (
    <Sheet open={!!trip} onClose={onClose} title={trip ? tx('Compra en {store}', { store: trip.store }) : ''}>
      {trip && <Trip key={trip.id} trip={trip} data={data} today={today} meId={meId} onClose={onClose} />}
    </Sheet>
  );
}

function Trip({ trip, data, today, meId, onClose }: { trip: ShoppingTrip; data: HouseData; today: string; meId: string | null; onClose: () => void }) {
  const [mode, setMode] = useState<'prep' | 'shop'>(trip.status === 'planned' && trip.date <= today && trip.items.some((i) => i.include) ? 'shop' : 'prep');
  const [result, setResult] = useState<{ total: number; left: number } | null>(null);
  const list = data.lists.find((l) => l.id === trip.listId);
  const task = trip.taskId ? data.tasks.find((t) => t.id === trip.taskId) : undefined;
  const who = task?.assigneeId ? data.members.find((m) => m.id === task.assigneeId)?.name : task?.autoAssign ? tx('quien esté libre') : task ? tx('sin asignar') : undefined;
  const save = (items: TripItem[], patch: Partial<ShoppingTrip> = {}) => upsert<ShoppingTrip>('trips', { ...trip, ...patch, items });
  const setItem = (id: string, p: Partial<TripItem>) => save(trip.items.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const included = trip.items.filter((i) => i.include);
  const spent = included.reduce((s, i) => s + (i.bought && i.price ? i.price : 0), 0);

  const finish = () => {
    const f = finishTrip(trip, today, meId ?? undefined);
    f.prices.forEach((p) => upsert<PriceRecord>('prices', p));
    upsert<ShoppingTrip>('trips', f.trip);
    if (list) upsert<ShoppingList>('lists', carryLeftovers(list, f.trip, f.leftovers));
    if (task) upsert<Task>('tasks', { ...task, done: true });
    setResult({ total: f.total, left: f.leftovers.length });
  };

  if (trip.status === 'done' || result) {
    const bought = trip.items.filter((i) => i.include && i.bought);
    return (
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl p-4" style={{ background: 'var(--brand-soft)' }}>
          <div className="eyebrow" style={{ color: 'var(--brand)' }}>{t('Compra terminada')}</div>
          <div className="display text-3xl font-bold mt-1">{fmtMoney(result?.total ?? bought.reduce((s, i) => s + (i.price ?? 0), 0))}</div>
          <div className="text-sm muted mt-1 first-letter:uppercase">{dayLabel(trip.date)} · {bought.length}{t(' productos')}</div>
          {result && result.left > 0 && <p className="text-sm mt-2">{result.left} {result.left === 1 ? tx('cosa quedó') : tx('cosas quedaron')}{t(' sin comprar: saldrán marcadas en la próxima compra de ')}{trip.store}.</p>}
        </div>
        <ul className="panel divide-y line">
          {bought.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-2 px-3 py-2.5 line">
              <span className="min-w-0"><span className="font-medium">{i.name}</span> <span className="text-xs muted">{fmtAmount(i.amount, i.unit)}</span></span>
              <span className="text-right shrink-0">
                <span className="mono text-sm">{i.price !== undefined ? fmtMoney(i.price) : '—'}</span>
                {i.price !== undefined && <span className="block text-[11px] muted mono">{(() => { const u = unitPriceOf(i.price, i.amount, i.unit); return fmtUnitPrice(u.unitPrice, u.base); })()}</span>}
              </span>
            </li>
          ))}
        </ul>
        <button className="btn btn-ghost" onClick={onClose}>{t('Cerrar')}</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="muted first-letter:uppercase">{dayLabel(trip.date)}{who ? ` · va ${who}` : ''}</span>
        <input id="trip-date" type="date" aria-label={t('Cambiar el día')} className="field !w-auto !min-h-9 text-sm" value={trip.date}
          onChange={(e) => {
            if (!e.target.value) return;
            save(trip.items, { date: e.target.value });
            if (task) upsert<Task>('tasks', { ...task, date: e.target.value, weekOf: undefined });
          }} />
      </div>
      <Segmented value={mode} onChange={setMode} options={[{ value: 'prep', label: tx('Preparar ({length})', { length: included.length }) }, { value: 'shop', label: tx('Comprando') }]} />
      {mode === 'prep' ? (
        <Prep trip={trip} data={data} list={list} setItem={setItem} save={save} />
      ) : (
        <Shop trip={trip} data={data} setItem={setItem} />
      )}
      {mode === 'shop' && included.length > 0 && (
        <div className="sticky bottom-0 pt-2 flex flex-col gap-2" style={{ background: 'var(--bg)' }}>
          <div className="flex items-baseline justify-between px-1">
            <span className="text-sm muted">{included.filter((i) => i.bought).length}{t(' de ')}{included.length}{t(' en el carro')}</span>
            <span className="display text-xl font-bold">{fmtMoney(spent)}</span>
          </div>
          <ConfirmButton className="btn btn-primary w-full" confirmLabel={t('¿Terminar la compra?')} onConfirm={finish}><Icon name="check" size={18} /> {t('Compra terminada')}</ConfirmButton>
        </div>
      )}
      <ConfirmButton className="btn btn-danger" confirmLabel={t('¿Borrar esta compra?')} onConfirm={() => { removeMany([{ coll: 'trips', id: trip.id }, ...(task ? [{ coll: 'tasks' as const, id: task.id }] : [])], tx('Compra borrada')); onClose(); }}>
        <Icon name="trash" size={18} /> {t('Borrar esta compra')}
      </ConfirmButton>
    </div>
  );
}

function RefLine({ data, name, store }: { data: HouseData; name: string; store: string }) {
  const ref = referenceFor(data.prices, name, store);
  if (!ref.lastHere && !ref.best) return null;
  const bestElsewhere = ref.best && (!ref.lastHere || ref.best.unitPrice < ref.lastHere.unitPrice - 0.001);
  return (
    <span className="block text-[12px] muted mt-0.5">
      {ref.lastHere && <>{t('Última vez aquí: ')}{fmtMoney(ref.lastHere.price)} · {fmtUnitPrice(ref.lastHere.unitPrice, ref.lastHere.baseUnit)}</>}
      {bestElsewhere && ref.best && (
        <span className="font-semibold" style={{ color: 'var(--brand)' }}>
          {ref.lastHere ? ' · ' : ''}{t('Mejor: ')}{fmtUnitPrice(ref.best.unitPrice, ref.best.baseUnit)}{t(' en ')}{ref.best.store}
        </span>
      )}
    </span>
  );
}

function Prep({ trip, data, list, setItem, save }: {
  trip: ShoppingTrip; data: HouseData; list?: ShoppingList;
  setItem: (id: string, p: Partial<TripItem>) => void; save: (items: TripItem[]) => void;
}) {
  const [text, setText] = useState('');
  const [toList, setToList] = useState(true);
  const q = text.trim().toLowerCase();
  const matches = useMemo(() => (q ? data.products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 5) : []), [q, data.products]);
  const add = (name: string, category: string, unit = data.products.find((p) => p.name.toLowerCase() === name.toLowerCase())?.unit ?? 'ud') => {
    if (!name.trim()) return;
    const item: TripItem = { id: uid('ti'), name: name.trim(), category, amount: 1, unit, include: true, bought: false };
    save([...trip.items, item]);
    if (toList && list && !list.items.some((i) => i.name.toLowerCase() === item.name.toLowerCase())) {
      upsert<ShoppingList>('lists', { ...list, items: [...list.items, { id: uid('it'), name: item.name, category, amount: 1, unit, checked: false }] });
    }
    setText('');
  };
  return (
    <>
      <p className="text-sm muted">{t('Marca lo que hace falta esta vez y ajusta las cantidades. La lista de ')}{trip.store}{t(' no cambia.')}</p>
      <div className="flex gap-2">
        <button className="chip text-sm" onClick={() => save(trip.items.map((i) => ({ ...i, include: true })))}>{t('Marcar todo')}</button>
        <button className="chip text-sm" onClick={() => save(trip.items.map((i) => ({ ...i, include: false })))}>{t('Ninguno')}</button>
      </div>
      {groupByCat(trip.items).map(([cat, items]) => (
        <section key={cat}>
          <h3 className="eyebrow mb-1">{cat}</h3>
          <ul className="card divide-y line">
            {items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1.5 p-2.5 line">
                <input type="checkbox" className="w-6 h-6 shrink-0" checked={i.include} aria-label={`Comprar ${i.name}`} onChange={() => setItem(i.id, { include: !i.include })} />
                <span className="flex-1 min-w-[9rem]" style={{ opacity: i.include ? 1 : 0.55 }}>
                  <span className="font-medium">{i.name}</span>
                  {i.carried && <span className="ml-1.5 text-[10px] font-bold rounded-full px-1.5 py-0.5 warn-bg warn">{t('pendiente')}</span>}
                  <RefLine data={data} name={i.name} store={trip.store} />
                </span>
                {i.include && <AmountInput compact amount={i.amount} unit={i.unit} onChange={(amount, unit) => setItem(i.id, { amount, unit })} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="panel p-3">
        <div className="flex gap-2">
          <input id="trip-add" className="field" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add(text, 'Otros')} placeholder={t('Añadir algo más…')} />
          <button className="btn btn-primary" disabled={!text.trim()} onClick={() => add(text, matches[0]?.name.toLowerCase() === q ? matches[0].category : 'Otros')}>+</button>
        </div>
        {matches.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {matches.map((p) => <button key={p.id} className="chip text-sm" onClick={() => add(p.name, p.category, p.unit)}>{p.name}</button>)}
          </div>
        )}
        {list && (
          <label className="flex items-center gap-2 text-sm mt-2">
            <input type="checkbox" checked={toList} onChange={(e) => setToList(e.target.checked)} /> {t('Añadirlo también a la lista de ')}{list.name}
          </label>
        )}
      </section>
    </>
  );
}

function Shop({ trip, data, setItem }: { trip: ShoppingTrip; data: HouseData; setItem: (id: string, p: Partial<TripItem>) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const items = trip.items.filter((i) => i.include);
  if (items.length === 0) return <p className="muted text-center py-6">{t('No hay nada marcado. Ve a «Preparar» y elige qué comprar.')}</p>;
  const pending = items.filter((i) => !i.bought);
  const done = items.filter((i) => i.bought);
  const start = (i: TripItem) => {
    const ref = referenceFor(data.prices, i.name, trip.store);
    const s = i.price ?? suggestedPrice(ref, i.amount, i.unit);
    setPrice(s !== undefined ? String(s).replace('.', ',') : '');
    setOpen(i.id);
  };
  const confirm = (i: TripItem) => {
    const n = parseFloat(price.replace(',', '.'));
    setItem(i.id, { bought: true, price: Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined });
    setOpen(null);
  };
  const row = (i: TripItem) => (
    <li key={i.id} className="line">
      <button className="w-full flex items-center gap-3 p-3 text-left" onClick={() => (open === i.id ? setOpen(null) : start(i))}>
        <span className="w-6 h-6 rounded-full border-2 shrink-0 flex items-center justify-center" style={{ borderColor: i.bought ? 'var(--brand)' : 'var(--line)', background: i.bought ? 'var(--brand)' : 'transparent', color: 'var(--on-brand)' }}>
          {i.bought && <Icon name="check" size={14} strokeWidth={2.6} />}
        </span>
        <span className="flex-1 min-w-0">
          <span className={`font-medium ${i.bought ? 'line-through muted' : ''}`}>{i.name}</span> <span className="text-xs muted">{fmtAmount(i.amount, i.unit)}</span>
          {!i.bought && <RefLine data={data} name={i.name} store={trip.store} />}
        </span>
        {i.bought && i.price !== undefined && <span className="mono text-sm">{fmtMoney(i.price)}</span>}
      </button>
      {open === i.id && (
        <div className="px-3 pb-3 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <AmountInput compact amount={i.amount} unit={i.unit} onChange={(amount, unit) => setItem(i.id, { amount, unit })} />
          </div>
          <div className="flex gap-2">
            <label className="relative flex-1">
              <input id={`price-${i.id}`} inputMode="decimal" className="field pr-8 mono" value={price} autoFocus onFocus={(e) => { const el = e.currentTarget; requestAnimationFrame(() => el.select()); }} onChange={(e) => setPrice(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && confirm(i)} placeholder={t('Precio pagado')} aria-label={t('Precio pagado')} />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 muted">€</span>
            </label>
            <button className="btn btn-primary" onClick={() => confirm(i)}>{t('Comprado')}</button>
          </div>
          {(() => {
            const n = parseFloat(price.replace(',', '.'));
            if (!Number.isFinite(n) || n <= 0) return <span className="text-xs muted">{tx('Pon el precio de la etiqueta para esta cantidad (opcional).')}</span>;
            const u = unitPriceOf(n, i.amount, i.unit);
            return <span className="text-xs muted">{t('Sale a ')}{fmtUnitPrice(u.unitPrice, u.base)}</span>;
          })()}
          {i.bought && <button className="text-sm underline self-start" onClick={() => { setItem(i.id, { bought: false, price: undefined }); setOpen(null); }}>{t('No lo he comprado')}</button>}
        </div>
      )}
    </li>
  );
  return (
    <>
      <ul className="card divide-y line">{pending.map(row)}</ul>
      {done.length > 0 && (
        <section>
          <h3 className="eyebrow mb-1">{t('En el carro')}</h3>
          <ul className="card divide-y line">{done.map(row)}</ul>
        </section>
      )}
      <p className="text-xs muted">{t('Toca un producto para poner el precio y marcarlo. Si es el mismo que la última vez, ya viene puesto.')}</p>
    </>
  );
}

export const tripLabel = (t: ShoppingTrip) => `${t.store} · ${shortDate(t.date)}`;
