import { useMemo, useState } from 'react';
import type { HouseData, ListItem, PriceRecord, Product, ShoppingList, ShoppingTrip, Task, Unit } from '../core/model';
import { uid } from '../core/ids';
import { SHOP_SECTIONS } from '../core/library';
import { fmtAmount, fmtMoney, fmtUnitPrice, historyOf, itemAmount, newTrip, parseList, productSummary, unitPriceOf } from '../core/shopping';
import { shortDate, t, t as tx } from '../i18n';
import { upsert, removeMany } from '../store';
import { Avatar, ConfirmButton, Field, MemberPicker, Segmented, Sheet } from './controls';
import { useMembers, useUi } from './ctx';
import { Icon } from './icons';
import { AmountInput, storeColor } from './shopParts';

const LIST_ICONS = ['🛒', '🏪', '🇸🇪', '🥝', '💊', '🐾', '🧴', '🥖', '🍷', '🎁'];
type ShopTab = 'trips' | 'lists' | 'products';

function groupBy<T>(items: T[], key: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const it of items) m.set(key(it), [...(m.get(key(it)) ?? []), it]);
  const order = (k: string) => (SHOP_SECTIONS.indexOf(k) + 100) % 100;
  return [...m.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]));
}

export function ShopView({ data, listId, setListId, meId, today }: { data: HouseData; listId: string | null; setListId: (id: string) => void; meId: string | null; today: string }) {
  const [tab, setTab] = useState<ShopTab>('trips');
  const [schedule, setSchedule] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={tab} onChange={setTab} options={[{ value: 'trips', label: tx('Compras') }, { value: 'lists', label: tx('Listas') }, { value: 'products', label: tx('Productos') }]} />
      {tab === 'trips' && <Trips data={data} onSchedule={() => setSchedule(listId ?? data.lists[0]?.id ?? '')} />}
      {tab === 'lists' && <Lists data={data} listId={listId} setListId={setListId} meId={meId} onSchedule={(id) => setSchedule(id)} />}
      {tab === 'products' && <Products data={data} />}
      <ScheduleSheet listId={schedule} onClose={() => setSchedule(null)} data={data} today={today} meId={meId} />
    </div>
  );
}

/* ---------- Compras ---------- */

function Trips({ data, onSchedule }: { data: HouseData; onSchedule: () => void }) {
  const ui = useUi();
  const { byId } = useMembers(data);
  const planned = data.trips.filter((t) => t.status === 'planned').sort((a, b) => a.date.localeCompare(b.date));
  const done = data.trips.filter((t) => t.status === 'done').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  const listIcon = (t: ShoppingTrip) => data.lists.find((l) => l.id === t.listId)?.icon ?? '🛒';
  const who = (t: ShoppingTrip) => {
    const task = t.taskId ? data.tasks.find((x) => x.id === t.taskId) : undefined;
    return task?.assigneeId ? byId.get(task.assigneeId) : undefined;
  };
  return (
    <>
      <button className="btn btn-primary" disabled={data.lists.length === 0} onClick={onSchedule}><Icon name="plus" size={18} /> {t('Programar una compra')}</button>
      {data.lists.length === 0 && <p className="text-sm muted text-center">{t('Primero crea una lista de tienda en «Listas».')}</p>}
      {planned.length === 0 ? (
        <div className="panel p-5 text-center">
          <p className="display text-lg font-semibold mb-1">{t('Nada programado')}</p>
          <p className="text-sm muted">{tx('Elige una lista (el normal, Kiwi…) y un día. Luego marcas solo lo que haga falta esa vez.')}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {planned.map((t) => {
            const inc = t.items.filter((i) => i.include);
            const m = who(t);
            return (
              <li key={t.id}>
                <button className="card w-full p-3.5 flex items-center gap-3 text-left" onClick={() => ui.openTrip(t.id)}>
                  <span className="text-2xl w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style={{ background: 'var(--bg-deep)' }}>{listIcon(t)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold">{t.store}</span>
                    <span className="block text-sm muted">{shortDate(t.date)} · {inc.length} {inc.length === 1 ? 'producto' : 'productos'}{inc.some((i) => i.bought) ? tx(' · {v0} en el carro', { v0: inc.filter((i) => i.bought).length }) : ''}</span>
                  </span>
                  {m && <Avatar member={m} size={28} />}
                  <Icon name="right" size={18} className="muted" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {done.length > 0 && (
        <section>
          <h3 className="eyebrow mb-1.5 mt-2">{t('Hechas')}</h3>
          <ul className="panel divide-y line">
            {done.map((t) => (
              <li key={t.id} className="line">
                <button className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left" onClick={() => ui.openTrip(t.id)}>
                  <span>{listIcon(t)} <b>{t.store}</b> <span className="text-sm muted">· {shortDate(t.date)}</span></span>
                  <span className="mono text-sm">{fmtMoney(t.items.reduce((s, i) => s + (i.include && i.bought && i.price ? i.price : 0), 0))}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function ScheduleSheet({ listId, onClose, data, today, meId }: { listId: string | null; onClose: () => void; data: HouseData; today: string; meId: string | null }) {
  return (
    <Sheet open={listId !== null} onClose={onClose} title={t('Programar una compra')}>
      {listId !== null && <Schedule initialList={listId} data={data} today={today} meId={meId} onClose={onClose} />}
    </Sheet>
  );
}

function Schedule({ initialList, data, today, meId, onClose }: { initialList: string; data: HouseData; today: string; meId: string | null; onClose: () => void }) {
  const ui = useUi();
  const { carers } = useMembers(data);
  const [lid, setLid] = useState(initialList || data.lists[0]?.id);
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<'person' | 'auto' | 'none'>('person');
  const [who, setWho] = useState<string | undefined>(meId ?? undefined);
  const [dur, setDur] = useState(45);
  const list = data.lists.find((l) => l.id === lid);
  const create = () => {
    if (!list) return;
    const trip = newTrip(list, date, data.household.id, meId ?? undefined);
    const task: Task = {
      id: uid('tsk'), householdId: data.household.id, title: tx('Compra en {name}', { name: list.name }), icon: list.icon ?? '🛒', durationMin: dur, date,
      windowStart: '08:00', windowEnd: '21:00', done: false, tripId: trip.id,
      assigneeId: mode === 'person' ? who : undefined, autoAssign: mode === 'auto',
    };
    upsert<ShoppingTrip>('trips', { ...trip, taskId: task.id });
    upsert<Task>('tasks', task);
    onClose();
    ui.openTrip(trip.id);
  };
  return (
    <div>
      <Field label={t('¿Qué lista?')}>
        <div className="flex flex-wrap gap-2">
          {data.lists.map((l) => <button key={l.id} className="chip" aria-pressed={l.id === lid} onClick={() => setLid(l.id)}>{l.icon} {l.name}</button>)}
        </div>
      </Field>
      <Field label={t('¿Qué día?')}><input id="trip-new-date" type="date" className="field" value={date} onChange={(e) => setDate(e.target.value || today)} /></Field>
      <Field label={t('¿Quién va?')}>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'person', label: tx('Elegir') }, { value: 'auto', label: tx('Quien esté libre') }, { value: 'none', label: tx('Sin asignar') }]} />
        {mode === 'person' && <MemberPicker members={carers} value={who} onChange={setWho} />}
      </Field>
      <Field label={t('¿Cuánto se tarda?')}>
        <div className="flex gap-2 flex-wrap">
          {[30, 45, 60, 90].map((m) => <button key={m} className="chip" aria-pressed={dur === m} onClick={() => setDur(m)}>{m}{t(' min')}</button>)}
        </div>
      </Field>
      <p className="text-xs muted mb-3">{t('Saldrá en la agenda como tarea «Compra en ')}{list?.name}{t('». Después eliges qué comprar esta vez.')}</p>
      <button className="btn btn-primary w-full" disabled={!list || (mode === 'person' && !who)} onClick={create}>{t('Crear y elegir productos')}</button>
    </div>
  );
}

/* ---------- Listas de tienda ---------- */

function Lists({ data, listId, setListId, meId, onSchedule }: { data: HouseData; listId: string | null; setListId: (id: string) => void; meId: string | null; onSchedule: (id: string) => void }) {
  const lists = [...data.lists].sort((a, b) => a.order - b.order);
  const list = lists.find((l) => l.id === listId) ?? lists[0];
  const [edit, setEdit] = useState<ShoppingList | null>(null);
  const [paste, setPaste] = useState(false);
  const newList = () => setEdit({ id: uid('lst'), householdId: data.household.id, name: '', icon: '🛒', items: [], order: lists.length });
  return (
    <>
      <p className="text-sm muted">{t('Una lista por tienda con lo que soléis comprar allí. Cada vez que vais, programas una compra y marcas solo lo necesario.')}</p>
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
        {lists.map((l) => (
          <button key={l.id} className="chip" aria-pressed={l.id === list?.id} onClick={() => setListId(l.id)}>{l.icon} {l.name} <span className="text-xs opacity-70">{l.items.length}</span></button>
        ))}
        <button className="chip" onClick={newList}>{t('+ Nueva lista')}</button>
        <button className="chip" onClick={() => setPaste(true)}>{t('Pegar una lista')}</button>
      </div>
      {list && (
        <>
          <ListEditor key={list.id} data={data} list={list} meId={meId} />
          <button className="btn btn-primary" onClick={() => onSchedule(list.id)}><Icon name="calendar" size={18} /> {t('Programar compra con esta lista')}</button>
          <button className="text-sm underline muted self-center" onClick={() => setEdit(list)}>{t('Cambiar nombre o borrar la lista')}</button>
        </>
      )}
      <Sheet open={paste} onClose={() => setPaste(false)} title={t('Pegar una lista')}>
        {paste && <PasteList data={data} currentId={list?.id} meId={meId} onDone={(id) => { setPaste(false); setListId(id); }} />}
      </Sheet>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.name || tx('Nueva lista')}>
        {edit && <ListSettings data={data} list={edit} onDone={(id) => { setEdit(null); if (id) setListId(id); }} />}
      </Sheet>
    </>
  );
}

function ListEditor({ data, list, meId }: { data: HouseData; list: ShoppingList; meId: string | null }) {
  const [text, setText] = useState('');
  const [amount, setAmount] = useState(1);
  const [unit, setUnit] = useState<Unit>('ud');
  const [section, setSection] = useState('Otros');
  const q = text.trim().toLowerCase();
  const matches = useMemo(() => (q ? data.products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 6) : []), [q, data.products]);
  const exact = data.products.find((p) => p.name.toLowerCase() === q);
  const [open, setOpen] = useState<ProductRow | null>(null);
  const save = (items: ListItem[]) => upsert<ShoppingList>('lists', { ...list, items });
  const add = (name: string, category: string, u: Unit = unit, a = amount) => {
    if (!name.trim() || list.items.some((i) => i.name.toLowerCase() === name.trim().toLowerCase())) { setText(''); return; }
    save([...list.items, { id: uid('it'), name: name.trim(), category, amount: a, unit: u, checked: false, addedBy: meId ?? undefined }]);
    if (!data.products.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())) {
      upsert<Product>('products', { id: uid('prd'), householdId: data.household.id, name: name.trim(), category, unit: u });
    }
    setText('');
    setAmount(1);
  };
  return (
    <>
      <section className="panel p-3">
        <input id="list-add" className="field" value={text} onChange={(e) => { setText(e.target.value); const p = data.products.find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase()); if (p?.unit) setUnit(p.unit); }}
          onKeyDown={(e) => e.key === 'Enter' && add(exact?.name ?? text, exact?.category ?? section)} placeholder={t('Añadir producto: leche, pan…')} />
        {matches.length > 0 && !exact && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {matches.map((p) => <button key={p.id} className="chip text-sm" onClick={() => add(p.name, p.category, p.unit ?? 'ud', 1)}>{p.name}</button>)}
          </div>
        )}
        {text.trim() && (
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <AmountInput compact amount={amount} unit={unit} onChange={(a, u) => { setAmount(a); setUnit(u); }} />
            {!exact && (
              <select id="list-section" className="field !w-auto !min-h-8 text-sm" value={section} onChange={(e) => setSection(e.target.value)} aria-label={t('Sección')}>
                {SHOP_SECTIONS.map((s) => <option key={s}>{s}</option>)}
              </select>
            )}
            <button className="btn btn-primary !min-h-8 text-sm" onClick={() => add(exact?.name ?? text, exact?.category ?? section)}>{t('Añadir')}</button>
          </div>
        )}
      </section>
      {list.items.length === 0 && <p className="text-center muted py-3">{t('Lista vacía. Añade los productos que soléis comprar en ')}{list.name}.</p>}
      {groupBy(list.items, (i) => i.category).map(([cat, items]) => (
        <section key={cat}>
          <h3 className="eyebrow mb-1">{cat}</h3>
          <ul className="card divide-y line">
            {items.map((i) => {
              const { amount: a, unit: u } = itemAmount(i);
              const sum = productSummary(data.prices, i.name);
              return (
                <li key={i.id} className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5 p-2.5 line">
                  <button className="flex-1 min-w-[10rem] text-left" onClick={() => setOpen({ name: i.name, category: i.category, product: data.products.find((x) => x.name.toLowerCase() === i.name.toLowerCase()) })}>
                    <span className="font-medium">{i.name}</span>
                    {i.carry && <span className="ml-1.5 text-[10px] font-bold rounded-full px-1.5 py-0.5 warn-bg warn">{t('pendiente')}</span>}
                    {sum.best
                      ? <span className="block text-[12px] muted">{t('Mejor: ')}{fmtUnitPrice(sum.best.unitPrice, sum.best.baseUnit)}{t(' en ')}{sum.best.store} · <u>{t('precios')}</u></span>
                      : <span className="block text-[12px]" style={{ color: 'var(--brand)' }}>{t('+ Apuntar precio')}</span>}
                  </button>
                  <AmountInput compact amount={a} unit={u} onChange={(amount, unit) => save(list.items.map((x) => (x.id === i.id ? { ...x, amount, unit, qty: undefined } : x)))} />
                  <button className="muted px-1.5" aria-label={`Quitar ${i.name}`} onClick={() => save(list.items.filter((x) => x.id !== i.id))}>✕</button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        {open && <ProductDetail key={open.name} row={open} data={data} onDone={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function ListSettings({ data, list, onDone }: { data: HouseData; list: ShoppingList; onDone: (id?: string) => void }) {
  const [l, setL] = useState(list);
  const exists = data.lists.some((x) => x.id === list.id);
  return (
    <div>
      <Field label={t('Nombre de la tienda')} hint={t('Así se llamarán las compras y el historial de precios.')}><input id="list-name" className="field" value={l.name} onChange={(e) => setL({ ...l, name: e.target.value })} placeholder={t('El normal, Kiwi…')} /></Field>
      <Field label={t('Icono')}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_ICONS.map((i) => <button key={i} className="chip !px-0 w-10 justify-center text-lg" aria-pressed={l.icon === i} onClick={() => setL({ ...l, icon: i })}>{i}</button>)}
        </div>
      </Field>
      <div className="flex gap-2 mt-4">
        {exists && <ConfirmButton onConfirm={() => { removeMany([{ coll: 'lists', id: l.id }], tx('Lista «{name}» borrada', { name: l.name })); onDone(); }} confirmLabel={t('¿Borrar la lista?')}><Icon name="trash" size={18} /></ConfirmButton>}
        <button className="btn btn-primary flex-1" disabled={!l.name.trim()} onClick={() => { upsert<ShoppingList>('lists', { ...l, name: l.name.trim() }); onDone(l.id); }}>{t('Guardar')}</button>
      </div>
    </div>
  );
}

/* ---------- Productos ---------- */

interface ProductRow { name: string; category: string; product?: Product }

function allProducts(data: HouseData): ProductRow[] {
  const m = new Map<string, ProductRow>();
  for (const p of data.products) m.set(p.name.toLowerCase(), { name: p.name, category: p.category, product: p });
  for (const l of data.lists) for (const i of l.items) if (!m.has(i.name.toLowerCase())) m.set(i.name.toLowerCase(), { name: i.name, category: i.category });
  for (const r of data.prices) if (!m.has(r.product.toLowerCase())) m.set(r.product.toLowerCase(), { name: r.product, category: r.category });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function Products({ data }: { data: HouseData }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<ProductRow | null>(null);
  const [onlyPriced, setOnlyPriced] = useState(false);
  const rows = allProducts(data).filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()) && (!onlyPriced || productSummary(data.prices, r.name).count > 0));
  return (
    <>
      <input id="prod-search" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Buscar producto…')} />
      <div className="flex gap-2">
        <button className="chip text-sm" aria-pressed={!onlyPriced} onClick={() => setOnlyPriced(false)}>{t('Todos')}</button>
        <button className="chip text-sm" aria-pressed={onlyPriced} onClick={() => setOnlyPriced(true)}>{t('Con precios')}</button>
        <button className="chip text-sm ml-auto" onClick={() => setOpen({ name: '', category: 'Otros' })}>{t('+ Nuevo')}</button>
      </div>
      {groupBy(rows, (r) => r.category).map(([cat, items]) => (
        <section key={cat}>
          <h3 className="eyebrow mb-1">{cat}</h3>
          <ul className="card divide-y line">
            {items.map((r) => {
              const s = productSummary(data.prices, r.name);
              return (
                <li key={r.name} className="line">
                  <button className="w-full flex items-center justify-between gap-2 p-3 text-left" onClick={() => setOpen(r)}>
                    <span className="min-w-0">
                      <span className="block font-medium">{r.name}</span>
                      {s.best ? (
                        <span className="block text-[12px] muted">{t('Mejor:')} <b style={{ color: 'var(--brand)' }}>{fmtUnitPrice(s.best.unitPrice, s.best.baseUnit)}</b> {t('en ')}{s.best.store} · {s.count} {s.count === 1 ? 'compra' : 'compras'}</span>
                      ) : (
                        <span className="block text-[12px] muted">{t('Sin precios todavía')}</span>
                      )}
                    </span>
                    {s.last && <span className="text-right shrink-0"><span className="block mono text-sm">{fmtMoney(s.last.price)}</span><span className="block text-[11px] muted">{s.last.store}</span></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {rows.length === 0 && <p className="text-center muted py-4">{t('No hay productos')}{q ? tx(' con «{q}»', { q }) : ''}.</p>}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name || tx('Nuevo producto')}>
        {open && <ProductDetail key={open.name} row={open} data={data} onDone={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function ProductDetail({ row, data, onDone }: { row: ProductRow; data: HouseData; onDone: () => void }) {
  const [name, setName] = useState(row.name);
  const [category, setCategory] = useState(row.category);
  const hist = historyOf(data.prices, row.name);
  const listUnit = data.lists.flatMap((l) => l.items).find((i) => i.name.toLowerCase() === row.name.toLowerCase())?.unit;
  const [unit, setUnit] = useState<Unit>(row.product?.unit ?? hist[0]?.unit ?? listUnit ?? 'ud');
  const usualUnit: Unit = hist[0]?.unit ?? listUnit ?? row.product?.unit ?? 'ud';
  const s = productSummary(data.prices, row.name);
  const byStore = groupBy(hist.filter((h) => h.baseUnit === s.last?.baseUnit), (h) => h.store)
    .map(([store, rs]) => ({ store, avg: rs.reduce((t, r) => t + r.unitPrice, 0) / rs.length, n: rs.length }))
    .sort((a, b) => a.avg - b.avg);
  const save = () => {
    if (!name.trim()) return;
    upsert<Product>('products', { id: row.product?.id ?? uid('prd'), householdId: data.household.id, name: name.trim(), category, unit });
    onDone();
  };
  return (
    <div className="flex flex-col gap-4">
      {row.name && <AddPrice data={data} product={row.name} category={category} defaultUnit={usualUnit} />}
      {s.best && (
        <div className="rounded-2xl p-4" style={{ background: 'var(--brand-soft)' }}>
          <div className="eyebrow" style={{ color: 'var(--brand)' }}>{t('Donde mejor te ha salido')}</div>
          <div className="display text-2xl font-bold mt-1">{fmtUnitPrice(s.best.unitPrice, s.best.baseUnit)}</div>
          <div className="text-sm muted">{s.best.store} · {shortDate(s.best.date)} · {fmtMoney(s.best.price)}{t(' por ')}{fmtAmount(s.best.amount, s.best.unit)}</div>
        </div>
      )}
      {byStore.length > 1 && (
        <section>
          <h3 className="eyebrow mb-2">{t('Precio medio por tienda')}</h3>
          <div className="flex flex-col gap-1.5">
            {byStore.map((b) => (
              <div key={b.store} className="flex items-center gap-2 text-sm">
                <span className="w-20 truncate">{b.store}</span>
                <span className="flex-1 h-5 rounded-md overflow-hidden" style={{ background: 'var(--bg-deep)' }}>
                  <span className="block h-full rounded-md" style={{ width: `${(b.avg / byStore[byStore.length - 1].avg) * 100}%`, background: storeColor(b.store) }} />
                </span>
                <span className="mono text-xs w-20 text-right">{fmtUnitPrice(b.avg, s.last!.baseUnit)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {hist.length > 1 && <PriceChart hist={hist.filter((h) => h.baseUnit === s.last?.baseUnit)} />}
      <section>
        <h3 className="eyebrow mb-1.5">{t('Historial')}</h3>
        {hist.length === 0 ? (
          <p className="text-sm muted">{t('Aún no hay precios. Se guardan cuando marcas el producto como comprado con su precio.')}</p>
        ) : (
          <div className="panel overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left muted text-xs"><th className="p-2 font-semibold">{t('Fecha')}</th><th className="p-2 font-semibold">{t('Tienda')}</th><th className="p-2 font-semibold text-right">{t('Precio')}</th><th className="p-2 font-semibold text-right">{t('Por unidad')}</th></tr></thead>
              <tbody>
                {hist.map((h) => (
                  <tr key={h.id} className="border-t line">
                    <td className="p-2 whitespace-nowrap">{shortDate(h.date)}</td>
                    <td className="p-2"><span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: storeColor(h.store) }} />{h.store}</td>
                    <td className="p-2 text-right mono whitespace-nowrap">{fmtMoney(h.price)}<span className="block text-[11px] muted">{fmtAmount(h.amount, h.unit)}</span></td>
                    <td className="p-2 text-right mono whitespace-nowrap" style={{ color: h.id === s.best?.id ? 'var(--brand)' : undefined, fontWeight: h.id === s.best?.id ? 700 : 400 }}>{fmtUnitPrice(h.unitPrice, h.baseUnit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel p-3">
        <h3 className="font-bold mb-2">{t('Datos del producto')}</h3>
        <Field label={t('Nombre')}><input id="prod-name-edit" className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('Sección')}>
          <select id="prod-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
            {[...new Set([...SHOP_SECTIONS, category])].map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label={t('Unidad habitual')}>
          <AmountInput compact amount={1} unit={unit} onChange={(_a, u) => setUnit(u)} />
        </Field>
        <div className="flex gap-2 mt-2">
          {row.product && <ConfirmButton onConfirm={() => { removeMany([{ coll: 'products', id: row.product!.id }], tx('«{name}» quitado del catálogo', { name: row.name })); onDone(); }} confirmLabel={t('¿Quitar del catálogo?')}><Icon name="trash" size={18} /></ConfirmButton>}
          <button className="btn btn-primary flex-1" disabled={!name.trim()} onClick={save}>{t('Guardar')}</button>
        </div>
      </section>
    </div>
  );
}

/** Evolución del precio por unidad, una línea por tienda. */
function PriceChart({ hist }: { hist: PriceRecord[] }) {
  if (hist.length < 2) return null;
  const W = 320, H = 150, P = { l: 44, r: 10, t: 10, b: 24 };
  const pts = [...hist].sort((a, b) => a.date.localeCompare(b.date));
  const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date) || t0 + 1;
  const vals = pts.map((p) => p.unitPrice);
  const lo = Math.min(...vals) * 0.95, hi = Math.max(...vals) * 1.05 || 1;
  const x = (d: string) => P.l + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / Math.max(0.0001, hi - lo)) * (H - P.t - P.b);
  const stores = groupBy(pts, (p) => p.store);
  const base = pts[0].baseUnit;
  return (
    <section>
      <h3 className="eyebrow mb-1.5">{t('Cómo ha cambiado')}</h3>
      <div className="panel p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={t('Evolución del precio por tienda')}>
          {[lo, (lo + hi) / 2, hi].map((v) => (
            <g key={v}>
              <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
              <text x={P.l - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">{v.toFixed(2)}</text>
            </g>
          ))}
          <text x={P.l} y={H - 6} fontSize="9" fill="var(--muted)">{shortDate(pts[0].date)}</text>
          <text x={W - P.r} y={H - 6} fontSize="9" fill="var(--muted)" textAnchor="end">{shortDate(pts[pts.length - 1].date)}</text>
          {stores.map(([store, rs]) => (
            <g key={store}>
              <polyline fill="none" stroke={storeColor(store)} strokeWidth="2" points={rs.map((r) => `${x(r.date)},${y(r.unitPrice)}`).join(' ')} />
              {rs.map((r) => <circle key={r.id} cx={x(r.date)} cy={y(r.unitPrice)} r="3" fill={storeColor(store)} />)}
            </g>
          ))}
        </svg>
        <div className="flex flex-wrap gap-3 px-1 pb-1 text-xs">
          {stores.map(([store]) => <span key={store} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full" style={{ background: storeColor(store) }} />{store}</span>)}
          <span className="muted ml-auto">€/{base === 'paq' ? 'paq.' : base}</span>
        </div>
      </div>
    </section>
  );
}

/** Pegar texto (una línea por producto) y convertirlo en lista. */
function PasteList({ data, meId, onDone }: { data: HouseData; currentId?: string; meId: string | null; onDone: (id: string) => void }) {
  const [target, setTarget] = useState<'new' | string>('new');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🎄');
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseList(text), [text]);
  const create = () => {
    const known = new Map(data.products.map((p) => [p.name.toLowerCase(), p]));
    let list: ShoppingList = target === 'new'
      ? { id: uid('lst'), householdId: data.household.id, name: name.trim() || tx('Lista nueva'), icon, items: [], order: data.lists.length }
      : data.lists.find((l) => l.id === target)!;
    const have = new Set(list.items.map((i) => i.name.toLowerCase()));
    const items: ListItem[] = [...list.items];
    for (const p of parsed) {
      if (have.has(p.name.toLowerCase())) continue;
      have.add(p.name.toLowerCase());
      const prod = known.get(p.name.toLowerCase());
      items.push({ id: uid('it'), name: prod?.name ?? p.name, category: prod?.category ?? p.category, amount: p.amount, unit: p.unit, checked: false, addedBy: meId ?? undefined });
      if (!prod) upsert<Product>('products', { id: uid('prd'), householdId: data.household.id, name: p.name, category: p.category, unit: p.unit });
    }
    list = { ...list, items };
    upsert<ShoppingList>('lists', list);
    onDone(list.id);
  };
  return (
    <div className="flex flex-col gap-3">
      <Field label={t('¿Dónde?')}>
        <div className="flex flex-wrap gap-2">
          <button className="chip" aria-pressed={target === 'new'} onClick={() => setTarget('new')}>{t('+ Lista nueva')}</button>
          {data.lists.map((l) => <button key={l.id} className="chip" aria-pressed={target === l.id} onClick={() => setTarget(l.id)}>{l.icon} {l.name}</button>)}
        </div>
      </Field>
      {target === 'new' && (
        <div className="flex gap-2">
          <select aria-label={t('Icono')} className="field !w-16 text-lg" value={icon} onChange={(e) => setIcon(e.target.value)}>
            {['🎄', ...LIST_ICONS].map((i) => <option key={i}>{i}</option>)}
          </select>
          <input id="paste-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Navidad')} />
        </div>
      )}
      <Field label={t('Productos')} hint={t('Uno por línea. Puedes poner cantidad y unidad («Langostinos 1 kg», «3 Polvorones») y secciones con «## Dulces».')}>
        <textarea id="paste-text" className="field min-h-48 mono text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={tx('## Dulces\nTurrón 2\nPolvorones 1 paq\n## Mar\nLangostinos 1 kg')} />
      </Field>
      {parsed.length > 0 && (
        <p className="text-sm muted">{parsed.length}{t(' productos en ')}{new Set(parsed.map((p) => p.category)).size}{t(' secciones: ')}{parsed.slice(0, 5).map((p) => `${p.name} (${fmtAmount(p.amount, p.unit)})`).join(', ')}{parsed.length > 5 ? '…' : ''}</p>
      )}
      <button className="btn btn-primary" disabled={parsed.length === 0 || (target === 'new' && !name.trim())} onClick={create}>
        {target === 'new' ? tx('Crear la lista con {length} productos', { length: parsed.length }) : tx('Añadir {length} productos', { length: parsed.length })}
      </button>
    </div>
  );
}

/** Apuntar a mano un precio visto o pagado (sin necesidad de una compra). */
function AddPrice({ data, product, category, defaultUnit }: { data: HouseData; product: string; category: string; defaultUnit: Unit }) {
  const stores = [...new Set([...data.lists.map((l) => l.name), ...data.prices.map((p) => p.store)])];
  const today = new Date().toISOString().slice(0, 10);
  const [store, setStore] = useState(stores[0] ?? '');
  const [date, setDate] = useState(today);
  const [price, setPrice] = useState('');
  const [amount, setAmount] = useState(1);
  const [unit, setUnit] = useState<Unit>(defaultUnit);
  const [ok, setOk] = useState('');
  const n = parseFloat(price.replace(',', '.'));
  const valid = store.trim() && Number.isFinite(n) && n > 0 && amount > 0;
  const preview = valid ? unitPriceOf(n, amount, unit) : null;
  const save = () => {
    if (!valid || !preview) return;
    upsert<PriceRecord>('prices', {
      id: uid('pr'), householdId: data.household.id, product, category, store: store.trim(), date,
      price: Math.round(n * 100) / 100, amount, unit, unitPrice: Math.round(preview.unitPrice * 1000) / 1000, baseUnit: preview.base,
    });
    setPrice('');
    setOk(tx('Guardado: {v0} en {v1}', { v0: fmtMoney(n), v1: store.trim() }));
    setTimeout(() => setOk(''), 2500);
  };
  return (
    <section className="card p-3">
      <h3 className="font-bold mb-2">{t('Apuntar un precio')}</h3>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {stores.map((st) => <button key={st} className="chip text-sm" aria-pressed={store === st} onClick={() => setStore(st)}>{st}</button>)}
      </div>
      <input id="price-store" className="field mb-2" value={store} onChange={(e) => setStore(e.target.value)} placeholder={t('Tienda (el normal, Kiwi, Suecia…)')} />
      <div className="flex gap-2 mb-2">
        <label className="relative flex-1">
          <input id="price-value" inputMode="decimal" className="field pr-8 mono" value={price} onFocus={(e) => { const el = e.currentTarget; requestAnimationFrame(() => el.select()); }} onChange={(e) => setPrice(e.target.value)} placeholder={t('Precio')} aria-label={t('Precio')} />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 muted">€</span>
        </label>
        <input id="price-date" type="date" className="field !w-auto" value={date} onChange={(e) => setDate(e.target.value || today)} aria-label={t('Fecha')} />
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-sm muted">{t('por')}</span>
        <AmountInput compact amount={amount} unit={unit} onChange={(a, u) => { setAmount(a); setUnit(u); }} />
      </div>
      {preview && <p className="text-xs muted mt-2">{t('Sale a ')}{fmtUnitPrice(preview.unitPrice, preview.base)}</p>}
      <button className="btn btn-primary w-full mt-2" disabled={!valid} onClick={save}>{t('Guardar precio')}</button>
      {ok && <p className="text-sm font-semibold mt-2" style={{ color: 'var(--brand)' }}>{ok}</p>}
    </section>
  );
}
