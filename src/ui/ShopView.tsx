import { useMemo, useState } from 'react';
import type { HouseData, ListItem, Product, ShoppingList } from '../core/model';
import { uid } from '../core/ids';
import { SHOP_SECTIONS } from '../core/library';
import { Icon } from './icons';
import { remove, upsert } from '../store';
import { ConfirmButton, Field, Sheet, Toggle } from './controls';
import { useUi } from './ctx';

const LIST_ICONS = ['🛒', '💊', '🐾', '🧴', '🏠', '🎁', '🥖', '🍷'];

function groupBy<T>(items: T[], key: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    m.set(k, [...(m.get(k) ?? []), it]);
  }
  const order = (k: string) => (SHOP_SECTIONS.indexOf(k) + 100) % 100;
  return [...m.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]));
}

export function ShopView({ data, listId, setListId, meId }: { data: HouseData; listId: string | null; setListId: (id: string) => void; meId: string | null }) {
  const ui = useUi();
  const lists = [...data.lists].sort((a, b) => a.order - b.order);
  const list = lists.find((l) => l.id === listId) ?? lists[0];
  const [editList, setEditList] = useState<ShoppingList | null>(null);
  const [showCatalog, setShowCatalog] = useState(false);

  const newList = () => setEditList({ id: uid('lst'), householdId: data.household.id, name: '', icon: '🛒', items: [], order: lists.length });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
        {lists.map((l) => (
          <button key={l.id} className="chip" aria-pressed={l.id === list?.id} onClick={() => setListId(l.id)}>
            {l.icon} {l.name} <span className="text-xs opacity-75">{l.items.filter((i) => !i.checked).length}</span>
          </button>
        ))}
        <button className="chip" onClick={newList}>+ Nueva lista</button>
      </div>

      {!list ? (
        <div className="card p-6 text-center muted">Crea tu primera lista: supermercado, farmacia…</div>
      ) : (
        <>
          <ListEditor key={list.id} data={data} list={list} meId={meId} />
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-ghost text-sm" onClick={() => setShowCatalog(true)}><Icon name="star" size={18} /> Habituales</button>
            <button className="btn btn-ghost text-sm" onClick={() => ui.openEntry({ kind: 'task', listId: list.id, title: `Compra ${list.name.toLowerCase()}`, icon: list.icon })}><Icon name="calendar" size={18} /> Crear tarea</button>
          </div>
          <button className="text-sm underline muted self-center" onClick={() => setEditList(list)}>Cambiar nombre o borrar la lista</button>
          <Sheet open={showCatalog} onClose={() => setShowCatalog(false)} title="Productos habituales">
            {showCatalog && <Catalog data={data} list={list} meId={meId} />}
          </Sheet>
        </>
      )}

      <Sheet open={!!editList} onClose={() => setEditList(null)} title={editList?.name ? editList.name : 'Nueva lista'}>
        {editList && <ListSettings data={data} list={editList} onDone={(id) => { setEditList(null); if (id) setListId(id); }} />}
      </Sheet>
    </div>
  );
}

function ListEditor({ data, list, meId }: { data: HouseData; list: ShoppingList; meId: string | null }) {
  const [text, setText] = useState('');
  const [qty, setQty] = useState('');
  const [section, setSection] = useState('Otros');
  const [remember, setRemember] = useState(true);
  const q = text.trim().toLowerCase();
  const matches = useMemo(() => (q ? data.products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 6) : []), [q, data.products]);
  const exact = data.products.find((p) => p.name.toLowerCase() === q);

  const save = (items: ListItem[]) => upsert<ShoppingList>('lists', { ...list, items });
  const addItem = (name: string, category: string) => {
    const existing = list.items.find((i) => i.name.toLowerCase() === name.toLowerCase());
    if (existing) save(list.items.map((i) => (i.id === existing.id ? { ...i, checked: false, qty: qty || i.qty } : i)));
    else save([...list.items, { id: uid('it'), name, category, qty: qty || undefined, checked: false, addedBy: meId ?? undefined }]);
    setText('');
    setQty('');
  };
  const addTyped = () => {
    if (!text.trim()) return;
    const cat = exact?.category ?? section;
    if (!exact && remember) upsert<Product>('products', { id: uid('prd'), householdId: data.household.id, name: text.trim(), category: cat });
    addItem(exact?.name ?? text.trim(), cat);
  };

  const pending = list.items.filter((i) => !i.checked);
  const done = list.items.filter((i) => i.checked);
  const toggle = (id: string) => save(list.items.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)));

  return (
    <>
      <section className="card p-3">
        <div className="flex gap-2">
          <input id="shop-add" className="field" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTyped()} placeholder="Añadir: leche, pan…" />
          <input id="shop-qty" className="field !w-20" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Cant." aria-label="Cantidad" />
          <button className="btn btn-primary" onClick={addTyped} disabled={!text.trim()}>+</button>
        </div>
        {matches.length > 0 && !exact && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {matches.map((p) => <button key={p.id} className="chip text-sm" onClick={() => addItem(p.name, p.category)}>{p.name}</button>)}
          </div>
        )}
        {text.trim() && !exact && (
          <div className="mt-2">
            <label className="text-xs font-semibold" htmlFor="shop-section">Sección</label>
            <select id="shop-section" className="field mt-1" value={section} onChange={(e) => setSection(e.target.value)}>
              {SHOP_SECTIONS.map((s) => <option key={s}>{s}</option>)}
            </select>
            <Toggle checked={remember} onChange={setRemember} label="Guardar en habituales" />
          </div>
        )}
      </section>

      {pending.length === 0 && done.length === 0 && <p className="text-center muted py-4">Lista vacía. Añade cosas arriba o desde Habituales.</p>}
      {groupBy(pending, (i) => i.category).map(([cat, items]) => (
        <section key={cat}>
          <h3 className="text-xs font-bold uppercase tracking-wide muted mb-1">{cat}</h3>
          <ul className="card divide-y line">
            {items.map((i) => (
              <li key={i.id} className="line">
                <label className="flex items-center gap-3 p-3 cursor-pointer min-h-12">
                  <input type="checkbox" className="w-6 h-6 shrink-0" checked={false} onChange={() => toggle(i.id)} />
                  <span className="flex-1 font-medium">{i.name}</span>
                  {i.qty && <span className="text-sm muted">{i.qty}</span>}
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {done.length > 0 && (
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wide muted mb-1">En el carro ({done.length})</h3>
          <ul className="card">
            {done.map((i) => (
              <li key={i.id}>
                <label className="flex items-center gap-3 p-3 cursor-pointer">
                  <input type="checkbox" className="w-6 h-6 shrink-0" checked onChange={() => toggle(i.id)} />
                  <span className="flex-1 line-through muted">{i.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <ConfirmButton className="btn btn-primary w-full mt-2" confirmLabel="¿Quitar lo comprado de la lista?" onConfirm={() => save(pending)}><Icon name="check" size={18} /> Compra hecha</ConfirmButton>
        </section>
      )}
    </>
  );
}

function Catalog({ data, list, meId }: { data: HouseData; list: ShoppingList; meId: string | null }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [section, setSection] = useState(SHOP_SECTIONS[0]);
  const live = data.lists.find((l) => l.id === list.id) ?? list;
  const inList = new Set(live.items.filter((i) => !i.checked).map((i) => i.name.toLowerCase()));
  const toggle = (p: Product) => {
    const exists = live.items.find((i) => i.name.toLowerCase() === p.name.toLowerCase());
    const items = inList.has(p.name.toLowerCase())
      ? live.items.filter((i) => i.id !== exists!.id)
      : exists
        ? live.items.map((i) => (i.id === exists.id ? { ...i, checked: false } : i))
        : [...live.items, { id: uid('it'), name: p.name, category: p.category, checked: false, addedBy: meId ?? undefined }];
    upsert<ShoppingList>('lists', { ...live, items });
  };
  return (
    <div>
      <p className="text-sm muted mb-3">Toca para añadir a «{live.name}». Toca otra vez para quitar.</p>
      {groupBy(data.products, (p) => p.category).map(([cat, ps]) => (
        <section key={cat} className="mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wide muted mb-1">{cat}</h3>
          <div className="flex flex-wrap gap-1.5">
            {ps.map((p) => (
              <span key={p.id} className="inline-flex">
                <button className="chip text-sm" aria-pressed={inList.has(p.name.toLowerCase())} onClick={() => toggle(p)}>{inList.has(p.name.toLowerCase()) ? '✓ ' : ''}{p.name}</button>
                {editing && <button className="ml-0.5 conflict px-1" aria-label={`Quitar ${p.name} de habituales`} onClick={() => remove('products', p.id)}>✕</button>}
              </span>
            ))}
          </div>
        </section>
      ))}
      <button className="text-sm underline" onClick={() => setEditing(!editing)}>{editing ? 'Terminar de editar' : 'Editar habituales'}</button>
      {editing && (
        <div className="card p-3 mt-3">
          <Field label="Nuevo producto habitual"><input id="prod-name" className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <select id="prod-section" className="field mb-2" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Sección">
            {SHOP_SECTIONS.map((s) => <option key={s}>{s}</option>)}
          </select>
          <button className="btn btn-primary w-full" disabled={!name.trim()} onClick={() => { upsert<Product>('products', { id: uid('prd'), householdId: data.household.id, name: name.trim(), category: section }); setName(''); }}>Añadir</button>
        </div>
      )}
    </div>
  );
}

function ListSettings({ data, list, onDone }: { data: HouseData; list: ShoppingList; onDone: (id?: string) => void }) {
  const [l, setL] = useState(list);
  const exists = data.lists.some((x) => x.id === list.id);
  return (
    <div>
      <Field label="Nombre"><input id="list-name" className="field" value={l.name} onChange={(e) => setL({ ...l, name: e.target.value })} placeholder="Mercadona" /></Field>
      <Field label="Icono">
        <div className="flex flex-wrap gap-1.5">
          {LIST_ICONS.map((i) => <button key={i} className="chip !px-0 w-10 justify-center text-lg" aria-pressed={l.icon === i} onClick={() => setL({ ...l, icon: i })}>{i}</button>)}
        </div>
      </Field>
      <div className="flex gap-2 mt-4">
        {exists && <ConfirmButton onConfirm={() => { remove('lists', l.id); onDone(); }} confirmLabel="¿Borrar la lista?"><Icon name="trash" size={18} /></ConfirmButton>}
        <button className="btn btn-primary flex-1" disabled={!l.name.trim()} onClick={() => { upsert<ShoppingList>('lists', { ...l, name: l.name.trim() }); onDone(l.id); }}>Guardar</button>
      </div>
    </div>
  );
}
