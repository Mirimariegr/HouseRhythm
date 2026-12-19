import { useState } from 'react';
import { t } from '../i18n';
import type { CheckItem, Commitment, HouseData, Note, Routine, ScheduledBlock, ShoppingList, Task } from '../core/model';
import { uid } from '../core/ids';
import { itemsFor, modeOf, newItem, toggleItem } from '../core/checklist';
import { useFeatures } from './features';
import { upsert, removeMany } from '../store';
import { Avatar, Toggle } from './controls';
import { Icon } from './icons';
import { useMembers, useUi } from './ctx';
import { linkedList, linkedTrip, notesFor, sourceOf } from './blockInfo';

function when(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Notas de una actividad, como un pequeño chat: «pregunta al veterinario por la vacuna». */
export function NotesPanel({ data, block, meId }: { data: HouseData; block: ScheduledBlock; meId: string | null }) {
  const { byId } = useMembers(data);
  const notes = notesFor(data, block);
  const repeating = block.sourceType === 'routine' || (block.sourceType === 'commitment' && !!data.commitments.find((c) => c.id === block.sourceId)?.repeatWeekly);
  const [text, setText] = useState('');
  const [onlyToday, setOnlyToday] = useState(true);

  const add = () => {
    if (!text.trim()) return;
    upsert<Note>('notes', {
      id: uid('note'), householdId: data.household.id, targetType: block.sourceType, targetId: block.sourceId,
      date: repeating && onlyToday ? block.date : undefined, authorId: meId ?? undefined, text: text.trim(),
      createdAt: new Date().toISOString(), resolved: false,
    });
    setText('');
  };

  return (
    <section className="card p-3">
      <h3 className="flex items-center gap-2 font-bold mb-2"><Icon name="note" size={18} /> {t('Notas')}</h3>
      {notes.length === 0 && <p className="text-sm muted mb-2">{t('Apunta lo que tiene que saber quien se encarga. Por ejemplo: «Pregunta por la vacuna y por qué se rasca la oreja».')}</p>}
      <ul className="flex flex-col gap-2 mb-3">
        {notes.map((n) => {
          const author = n.authorId ? byId.get(n.authorId) : undefined;
          return (
            <li key={n.id} className="rounded-xl p-2.5" style={{ background: n.resolved ? 'var(--line)' : 'var(--warn-bg)' }}>
              <div className="flex items-center gap-2 text-xs muted mb-1">
                {author && <Avatar member={author} size={20} />}
                <span className="font-semibold">{author?.name ?? t('Alguien')}</span>
                <span>· {when(n.createdAt)}</span>
                {!n.date && repeating && <span>{t('· siempre')}</span>}
              </div>
              <p className={`text-sm whitespace-pre-wrap ${n.resolved ? 'line-through muted' : ''}`}>{n.text}</p>
              <div className="flex gap-3 mt-1.5 text-xs font-semibold">
                <button className="underline" onClick={() => upsert<Note>('notes', { ...n, resolved: !n.resolved })}>{n.resolved ? t('Reabrir') : t('Marcar como resuelta')}</button>
                {(!n.authorId || n.authorId === meId) && <button className="underline conflict" onClick={() => removeMany([{ coll: 'notes', id: n.id }], t('Nota borrada'))}>{t('Borrar')}</button>}
              </div>
            </li>
          );
        })}
      </ul>
      <textarea id="note-text" className="field min-h-20" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Escribe una nota…')} />
      {repeating && <Toggle checked={onlyToday} onChange={setOnlyToday} label={t('Solo para este día')} hint={t('Si lo quitas, la nota aparece todos los días.')} />}
      <button className="btn btn-primary w-full mt-2" disabled={!text.trim()} onClick={add}>{t('Añadir nota')}</button>
    </section>
  );
}

/** Checklist del bloque: según el plan, pasos que se reinician o pendientes que pasan a la siguiente vez. */
export function ChecklistPanel({ data, block, onEdit }: { data: HouseData; block: ScheduledBlock; onEdit?: () => void }) {
  const ui = useUi();
  const src = sourceOf(data, block) as Commitment | Routine | Task | undefined;
  const [text, setText] = useState('');
  const [openList, setOpenList] = useState(false);
  const features = useFeatures();
  if (!src) return null;
  if (!features.checklist && (src.checklist ?? []).length === 0) return null;
  const coll = block.sourceType === 'commitment' ? 'commitments' : block.sourceType === 'routine' ? 'routines' : 'tasks';
  const date = block.occurrence ?? block.date;
  const mode = modeOf(src);
  const shown = itemsFor(src, date);
  if ((src.checklist ?? []).length === 0 && !openList) {
    return <button className="text-sm underline self-start muted" onClick={() => setOpenList(true)}>{t('✅ Añadir checklist')}</button>;
  }
  const save = (checklist: CheckItem[]) => upsert(coll, { ...src, checklist });
  const add = () => {
    if (!text.trim()) return;
    save([...(src.checklist ?? []), newItem(src, uid('chk'), text.trim(), date)]);
    setText('');
  };
  const done = shown.filter((x) => x.done).length;
  return (
    <section className="card p-3">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <h3 className="flex items-center gap-2 font-bold"><Icon name="list" size={18} /> {t('Checklist')}</h3>
        {shown.length > 0 && <span className="mono text-sm font-semibold" style={{ color: 'var(--brand)' }}>{done}/{shown.length}</span>}
      </div>
      {mode !== 'once' && (
        <p className="text-xs muted mb-2">
          {mode === 'reset' ? t('Se reinicia cada vez.') : t('Lo que no taches pasa a la siguiente vez.')}{' '}
          <button className="underline" onClick={() => { onEdit?.(); ui.openEntry({ kind: block.sourceType, editId: block.sourceId }); }}>{t('Cambiar en el plan')}</button>
        </p>
      )}
      <ul className="flex flex-col gap-1 mb-2">
        {shown.map(({ item: it, done: isDone, carried }) => (
          <li key={it.id} className="flex items-center gap-2">
            <input type="checkbox" className="w-5 h-5" checked={isDone} onChange={() => save(toggleItem(src, it.id, date))} aria-label={it.text} />
            <span className={`flex-1 ${isDone ? 'line-through muted' : ''}`}>{it.text}{carried && <span className="text-[11px] font-semibold ml-1.5" style={{ color: 'var(--warn)' }}>{t('de antes')}</span>}</span>
            <button className="muted px-2" aria-label={`Quitar ${it.text}`} onClick={() => save((src.checklist ?? []).filter((x) => x.id !== it.id))}>✕</button>
          </li>
        ))}
        {shown.length === 0 && <li className="text-sm muted">{t('Nada pendiente. 🎉')}</li>}
      </ul>
      <div className="flex gap-2">
        <input id="check-text" className="field" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={mode === 'carry' ? t('Nuevo pendiente…') : t('Llevar la cartilla…')} />
        <button className="btn btn-ghost" onClick={add} disabled={!text.trim()}>+</button>
      </div>
    </section>
  );
}

/** Compra concreta vinculada a la tarea. */
export function LinkedTripPanel({ data, block }: { data: HouseData; block: ScheduledBlock }) {
  const ui = useUi();
  const trip = linkedTrip(data, block);
  if (!trip) return null;
  const inc = trip.items.filter((i) => i.include);
  const inCart = inc.filter((i) => i.bought).length;
  return (
    <section className="card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0">
          <span className="block font-bold">{t('🛒 Compra en ')}{trip.store}</span>
          <span className="block text-sm muted">{trip.status === 'done' ? t('Terminada') : t('{n} productos', { n: inc.length }) + (inCart ? ' · ' + t('{n} en el carro', { n: inCart }) : '')}</span>
        </span>
        <button className="btn btn-primary !min-h-10 text-sm" onClick={() => ui.openTrip(trip.id)}>{trip.status === 'done' ? t('Ver') : t('Abrir la lista')}</button>
      </div>
      {trip.status !== 'done' && inc.length > 0 && (
        <p className="text-sm mt-2">{inc.slice(0, 6).map((i) => i.name).join(', ')}{inc.length > 6 ? '…' : ''}</p>
      )}
    </section>
  );
}

/** Lista de la compra vinculada a la tarea: se tacha desde aquí. */
export function LinkedListPanel({ data, block }: { data: HouseData; block: ScheduledBlock }) {
  const ui = useUi();
  const list = linkedList(data, block);
  if (!list) return null;
  const toggle = (id: string) => upsert<ShoppingList>('lists', { ...list, items: list.items.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)) });
  const pending = list.items.filter((i) => !i.checked);
  const done = list.items.filter((i) => i.checked);
  return (
    <section className="card p-3">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-bold">{list.icon ?? '🛒'} {list.name}</h3>
        <button className="text-sm underline" onClick={() => ui.openList(list.id)}>{t('Abrir lista')}</button>
      </div>
      {list.items.length === 0 && <p className="text-sm muted">{t('La lista está vacía.')}</p>}
      <ul className="flex flex-col gap-1">
        {[...pending, ...done].map((i) => (
          <li key={i.id}>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="w-5 h-5" checked={i.checked} onChange={() => toggle(i.id)} />
              <span className={i.checked ? 'line-through muted' : ''}>{i.name}{i.qty ? ` · ${i.qty}` : ''}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
