import { useMemo, useState } from 'react';
import type { Commitment, HouseData, Member, Routine, Task, Template } from '../core/model';
import { uid } from '../core/ids';
import { ACTIVITY_ICONS, CATEGORIES } from '../core/library';
import { fmt, isValidTime, nowIn, startOfWeek, toMin, weekday } from '../core/time';
import { buildWeek } from '../core/planner/buildWeek';
import { dayLabel } from '../i18n';
import { S } from '../i18n';
import { remove, upsert } from '../store';
import { Avatar, ConfirmButton, Field, IconPicker, MemberPicker, Segmented, Sheet, Toggle, WeekdayPicker } from './controls';
import { Icon } from './icons';
import { useMembers, type EntryKind, type EntryRequest } from './ctx';

interface Draft {
  kind: EntryKind;
  memberId?: string;
  title: string;
  icon?: string;
  date: string;
  start: string;
  end: string;
  repeatWeekly: boolean;
  travelBefore: number;
  travelAfter: number;
  needsCare: boolean;
  caregiverId?: string;
  /** Con quién va: undefined = solo/a, 'auto' = quien esté libre, o id de miembro. */
  withId?: string;
  /** Si la persona elegida no puede, buscar otra libre. */
  fallback: boolean;
  weekdays: number[];
  durationMin: number;
  hasDate: boolean;
  repeatWeekdays: number[];
  windowStart: string;
  windowEnd: string;
  splittable: boolean;
  firstStep: string;
  templateId?: string;
  saveAsTemplate: boolean;
  listId?: string;
  /** Horario fijo: una vez, cada semana (días) o todos los días. */
  repeat: 'once' | 'weekly' | 'daily';
  /** Tarea de la casa: para alguien, a quien esté libre o sin asignar. */
  assignMode: 'person' | 'auto' | 'none';
  candidates: string[];
}

function addMin(t: string, m: number) {
  return fmt((toMin(t) + m) % (24 * 60));
}

function fromRequest(req: EntryRequest, data: HouseData, fallbackDate: string): Draft {
  const base: Draft = {
    kind: req.kind ?? 'commitment', memberId: req.memberId, title: req.title ?? '', icon: req.icon, listId: req.listId, date: req.date ?? fallbackDate,
    start: '', end: '', repeatWeekly: false, travelBefore: 0, travelAfter: 0, needsCare: false,
    weekdays: [], durationMin: 30, hasDate: !!req.date && !req.editId, repeatWeekdays: [], windowStart: '08:00', windowEnd: '21:00',
    splittable: false, firstStep: '', saveAsTemplate: false, fallback: req.kind === 'routine',
    repeat: req.kind === 'routine' ? 'daily' : 'once', assignMode: 'none', candidates: [],
  };
  const pet = (id?: string) => data.members.find((m) => m.id === id)?.kind === 'pet';
  if (req.editId) {
    const c = data.commitments.find((x) => x.id === req.editId);
    if (c) return { ...base, kind: 'commitment', memberId: c.memberId, title: c.title, icon: c.icon, date: c.date, start: c.start, end: c.end, repeatWeekly: c.repeatWeekly, travelBefore: c.travelBefore, travelAfter: c.travelAfter, needsCare: !!c.needsCare, caregiverId: c.caregiverId, withId: c.needsCare ? c.caregiverId ?? 'auto' : undefined, fallback: !c.caregiverFixed, templateId: c.templateId, listId: c.listId,
      repeat: !c.repeatWeekly ? 'once' : c.weekdays?.length === 7 ? 'daily' : 'weekly', weekdays: c.weekdays?.length ? c.weekdays : [weekday(c.date)] };
    const r = data.routines.find((x) => x.id === req.editId);
    if (r) return { ...base, kind: 'routine', memberId: r.memberId, title: r.title, icon: r.icon, start: r.start, end: r.end, weekdays: r.weekdays, needsCare: r.needsCare, caregiverId: r.preferredCaregiverId, withId: r.needsCare ? r.preferredCaregiverId ?? 'auto' : undefined, fallback: !r.caregiverFixed, listId: r.listId,
      repeat: r.weekdays.length === 0 || r.weekdays.length === 7 ? 'daily' : 'weekly' };
    const t = data.tasks.find((x) => x.id === req.editId);
    if (t) return { ...base, kind: 'task', memberId: t.memberId, title: t.title, icon: t.icon, durationMin: t.durationMin, hasDate: !!t.date, date: t.date ?? base.date, repeatWeekdays: t.repeatWeekdays ?? [], windowStart: t.windowStart, windowEnd: t.windowEnd, splittable: !!t.splittable, firstStep: t.firstStep ?? '', caregiverId: t.assigneeId, listId: t.listId,
      assignMode: t.autoAssign ? 'auto' : t.assigneeId ? 'person' : 'none', candidates: t.candidates ?? [] };
  }
  if (req.template) {
    const tp = req.template;
    const start = tp.start ?? '';
    const end = tp.end ?? (start ? addMin(start, tp.durationMin ?? 60) : '');
    return {
      ...base, kind: tp.kind, title: tp.displayTitle, icon: tp.icon, start, end,
      memberId: tp.memberId ?? req.memberId, travelBefore: tp.travelBefore, travelAfter: tp.travelAfter,
      listId: req.listId ?? (/compra/i.test(tp.name) ? data.lists[0]?.id : undefined),
      needsCare: tp.needsCare || pet(tp.memberId ?? req.memberId), withId: tp.needsCare || pet(tp.memberId ?? req.memberId) ? 'auto' : undefined, fallback: tp.kind === 'routine', durationMin: tp.durationMin ?? 30, templateId: tp.id,
      repeat: tp.kind === 'routine' ? 'daily' : 'once',
    };
  }
  return { ...base, needsCare: pet(req.memberId), withId: pet(req.memberId) ? 'auto' : undefined };
}

export function EntrySheet({ req, data, onClose, defaultDate }: { req: EntryRequest | null; data: HouseData; onClose: () => void; defaultDate: string }) {
  const editing = !!req?.editId;
  const [picked, setPicked] = useState<EntryRequest | null>(null);
  const effective = picked ?? req;
  const showLibrary = !!req && !editing && !req.template && !req.listId && !picked;
  return (
    <Sheet open={!!req} onClose={() => { setPicked(null); onClose(); }} title={editing ? S.edit : showLibrary ? '¿Qué quieres apuntar?' : S.add}>
      {req && showLibrary && <Library data={data} onPick={(t) => setPicked({ ...req, template: t, kind: t?.kind ?? req.kind })} />}
      {req && !showLibrary && effective && (
        <Form key={JSON.stringify(effective)} req={effective} data={data} defaultDate={defaultDate} onDone={() => { setPicked(null); onClose(); }} />
      )}
    </Sheet>
  );
}

function Library({ data, onPick }: { data: HouseData; onPick: (t?: Template) => void }) {
  const memberName = (id?: string) => data.members.find((m) => m.id === id)?.name;
  return (
    <div className="flex flex-col gap-4">
      <button className="btn btn-primary" onClick={() => onPick(undefined)}><Icon name="edit" size={18} /> Algo nuevo, en blanco</button>
      {CATEGORIES.map((c) => {
        const list = data.templates.filter((t) => (t.category ?? 'otros') === c.id);
        if (!list.length) return null;
        return (
          <section key={c.id}>
            <h3 className="text-sm font-bold muted mb-2">{c.icon} {c.label}</h3>
            <div className="grid grid-cols-2 gap-2">
              {list.map((t) => (
                <button key={t.id} className="card p-3 text-left flex items-center gap-2 min-h-14" onClick={() => onPick(t)}>
                  <span className="text-2xl">{t.icon ?? '•'}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-sm leading-tight">{t.name}</span>
                    <span className="block text-xs muted">
                      {t.start && t.end ? `${t.start}–${t.end}` : t.durationMin ? `${t.durationMin} min` : ''}
                      {t.memberId ? ` · ${memberName(t.memberId)}` : ''}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Form({ req, data, defaultDate, onDone }: { req: EntryRequest; data: HouseData; defaultDate: string; onDone: () => void }) {
  const { sorted, byId, carers } = useMembers(data);
  const [pin, setPin] = useState<{ date: string; start: string; end: string; doer: string } | null>(null);
  const [d, setD] = useState<Draft>(() => fromRequest(req, data, defaultDate));
  const [error, setError] = useState('');
  const set = (p: Partial<Draft>) => {
    setError('');
    setD((x) => ({ ...x, ...p }));
  };
  const member = d.memberId ? byId.get(d.memberId) : undefined;
  const isPet = member?.kind === 'pet';
  const overnight = d.kind === 'commitment' && isValidTime(d.start) && isValidTime(d.end) && toMin(d.end) <= toMin(d.start);
  const hid = data.household.id;
  const otherCarers = useMemo(() => carers.filter((c) => c.id !== d.memberId), [carers, d.memberId]);

  const save = () => {
    if (!d.title.trim()) return setError('Ponle un nombre.');
    if (d.kind !== 'task' && !d.memberId) return setError('Elige para quién es.');
    if (d.kind !== 'task' && (!d.start || !d.end)) return setError('Pon la hora de inicio y de fin.');
    if (d.kind !== 'task' && (!isValidTime(d.start) || !isValidTime(d.end))) return setError('Revisa las horas.');
    if (d.kind !== 'task' && d.repeat !== 'once' && toMin(d.end) <= toMin(d.start) && !byId.get(d.memberId ?? '')?.canCare) return setError('Tiene que terminar después de empezar.');
    if (d.kind === 'task' && (!(d.durationMin > 0) || toMin(d.windowEnd) <= toMin(d.windowStart))) return setError('Revisa la duración y la franja.');

    if (d.kind !== 'task' && d.repeat === 'weekly' && d.weekdays.length === 0) return setError('Elige qué días se repite.');
    // Horario fijo → por dentro: una vez o repetido por un adulto = compromiso; repetido de mascota o peque = rutina.
    {
      const own = byId.get(d.memberId ?? '');
      const comp = d.withId && d.withId !== 'auto' ? byId.get(d.withId) : undefined;
      const blockOwner = own?.canCare && comp && !comp.canCare ? comp : own;
      if (d.kind !== 'task') d.kind = d.repeat !== 'once' && blockOwner && !blockOwner.canCare ? 'routine' : 'commitment';
    }
    const id = req.editId ?? uid(d.kind.slice(0, 3));
    const title = d.title.trim();
    // Si se ha cambiado el tipo al editar, se borra el original.
    if (req.editId) {
      const oldColl = data.commitments.some((x) => x.id === id) ? 'commitments' : data.routines.some((x) => x.id === id) ? 'routines' : 'tasks';
      const newColl = d.kind === 'commitment' ? 'commitments' : d.kind === 'routine' ? 'routines' : 'tasks';
      if (oldColl !== newColl) remove(oldColl, id);
    }
    // «Ir con»: si una persona adulta va con una mascota o un peque, el bloque es de quien necesita compañía.
    const owner = byId.get(d.memberId ?? '');
    const companion = d.withId && d.withId !== 'auto' ? byId.get(d.withId) : undefined;
    const swap = !!owner?.canCare && !!companion && !companion.canCare;
    const care = {
      memberId: swap ? companion!.id : d.memberId!,
      needsCare: !!d.withId,
      caregiverId: swap ? owner!.id : companion?.id,
      caregiverFixed: swap || (!!companion && !d.fallback),
    };
    if (d.kind === 'commitment') {
      const old = data.commitments.find((x) => x.id === id);
      upsert<Commitment>('commitments', {
        ...old, id, householdId: hid, memberId: care.memberId, title, icon: d.icon, date: d.date, start: d.start, end: d.end,
        repeatWeekly: d.repeat !== 'once', weekdays: d.repeat === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : d.repeat === 'weekly' ? d.weekdays : undefined,
        travelBefore: d.travelBefore, travelAfter: d.travelAfter,
        needsCare: care.needsCare, caregiverId: care.caregiverId, caregiverFixed: care.caregiverFixed, templateId: d.templateId, listId: d.listId,
      });
    } else if (d.kind === 'routine') {
      const old = data.routines.find((x) => x.id === id);
      upsert<Routine>('routines', {
        ...old, id, householdId: hid, memberId: care.memberId, title, icon: d.icon, start: d.start, end: d.end,
        weekdays: d.repeat === 'daily' ? [] : d.weekdays, needsCare: care.needsCare, preferredCaregiverId: care.caregiverId, caregiverFixed: care.caregiverFixed, listId: d.listId,
      });
    } else {
      const old = data.tasks.find((x) => x.id === id);
      const recurring = d.repeatWeekdays.length > 0;
      upsert<Task>('tasks', {
        done: false, ...old, id, householdId: hid, title, icon: d.icon, memberId: d.memberId,
        assigneeId: !d.memberId && d.assignMode !== 'person' ? undefined : d.caregiverId,
        autoAssign: !d.memberId && d.assignMode === 'auto',
        candidates: !d.memberId && d.assignMode === 'auto' && d.candidates.length ? d.candidates : undefined,
        durationMin: d.durationMin, date: !recurring && d.hasDate ? d.date : undefined,
        weekOf: !recurring && !d.hasDate ? startOfWeek(d.date) : undefined,
        repeatWeekdays: recurring ? d.repeatWeekdays : undefined,
        windowStart: d.windowStart, windowEnd: d.windowEnd, splittable: d.splittable, firstStep: d.firstStep || undefined,
        listId: d.listId,
        ...(pin && !recurring && !d.splittable
          ? { accepted: true, date: pin.date, weekOf: undefined, windowStart: pin.start, windowEnd: pin.end, assigneeId: d.memberId === pin.doer ? (d.caregiverId || undefined) : pin.doer, autoAssign: false }
          : { accepted: old?.accepted }),
      });
    }
    if (d.saveAsTemplate) {
      upsert<Template>('templates', {
        id: uid('tpl'), householdId: hid, kind: d.kind, category: 'otros', name: title, displayTitle: title, icon: d.icon,
        start: d.kind === 'task' ? undefined : d.start, end: d.kind === 'task' ? undefined : d.end,
        durationMin: d.kind === 'task' ? d.durationMin : undefined, memberId: d.memberId, aliases: [],
        travelBefore: d.travelBefore, travelAfter: d.travelAfter, needsCare: !!d.withId,
      });
    }
    onDone();
  };

  const del = () => {
    if (!req.editId) return;
    const coll = d.kind === 'commitment' ? 'commitments' : d.kind === 'routine' ? 'routines' : 'tasks';
    remove(coll, req.editId);
    onDone();
  };

  return (
    <div>
      <Segmented value={d.kind === 'task' ? 'task' : 'fixed'} onChange={(k) => set({ kind: k === 'task' ? 'task' : 'commitment' })}
        options={[{ value: 'fixed', label: 'Horario fijo' }, { value: 'task', label: 'Tarea' }]} />
      <p className="text-xs muted -mt-1 mb-3">{d.kind === 'task' ? 'No tiene hora: la app le busca hueco o espera a que alguien la asigne.' : 'Tiene hora: trabajo, gimnasio, Toastmasters, paseos, médico… Puede repetirse.'}</p>

      <Field label={d.kind === 'task' ? 'De quién es (opcional)' : '¿Para quién?'}>
        <MemberPicker members={sorted} value={d.memberId} allowNone={d.kind === 'task'} noneLabel="De la casa"
          onChange={(memberId) => set({ memberId, withId: byId.get(memberId ?? '')?.canCare ? undefined : 'auto', caregiverId: d.kind === 'task' ? d.caregiverId : undefined })} />
      </Field>

      <Field label="¿Qué es?">
        <input className="field" value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder={d.kind === 'routine' ? 'Paseo' : d.kind === 'task' ? 'Cocinar' : 'Trabajo'} />
      </Field>
      <details className="mb-3">
        <summary className="text-sm font-semibold cursor-pointer">Icono {d.icon ?? ''}</summary>
        <div className="mt-2"><IconPicker value={d.icon} options={ACTIVITY_ICONS} onChange={(icon) => set({ icon })} /></div>
      </details>

      {d.kind !== 'task' && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Empieza *"><input type="time" className="field" required value={d.start}
            onChange={(e) => set({ start: e.target.value, end: !d.end && e.target.value && isValidTime(e.target.value) ? addMin(e.target.value, d.durationMin || 60) : d.end })} /></Field>
          <Field label="Termina *"><input type="time" className="field" required value={d.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
      )}
      {overnight && <p className="text-xs warn -mt-2 mb-3">Termina al día siguiente (turno de noche).</p>}

      {d.kind !== 'task' && (
        <>
          <Field label="¿Se repite?">
            <Segmented value={d.repeat} onChange={(repeat) => set({ repeat, weekdays: repeat === 'weekly' && d.weekdays.length === 0 ? [weekday(d.date)] : d.weekdays })}
              options={[{ value: 'once', label: 'Una vez' }, { value: 'weekly', label: 'Cada semana' }, { value: 'daily', label: 'Todos los días' }]} />
            {d.repeat === 'weekly' && <WeekdayPicker value={d.weekdays} onChange={(weekdays) => set({ weekdays })} />}
          </Field>
          {(d.repeat === 'once' || member?.canCare) && (
            <Field label={d.repeat === 'once' ? 'Día' : 'Desde'}><input type="date" className="field" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Ir (min)"><input type="number" min={0} step={5} className="field" value={d.travelBefore} onChange={(e) => set({ travelBefore: Number(e.target.value) || 0 })} /></Field>
            <Field label="Volver (min)"><input type="number" min={0} step={5} className="field" value={d.travelAfter} onChange={(e) => set({ travelAfter: Number(e.target.value) || 0 })} /></Field>
          </div>
        </>
      )}

      {d.kind === 'task' && (
        <>
          <Field label="Duración (min)">
            <div className="flex gap-2 flex-wrap">
              {[15, 25, 45, 60, 90].map((m) => (
                <button type="button" key={m} className="chip" aria-pressed={d.durationMin === m} onClick={() => set({ durationMin: m })}>{m}</button>
              ))}
              <input type="number" min={5} step={5} className="field !w-24" value={d.durationMin} onChange={(e) => set({ durationMin: Number(e.target.value) || 0 })} />
            </div>
          </Field>
          <Field label="Cuándo">
            <Segmented value={d.repeatWeekdays.length ? 'repeat' : d.hasDate ? 'date' : 'week'} onChange={(v) => set({ hasDate: v === 'date', repeatWeekdays: v === 'repeat' ? [1, 2, 3, 4, 5] : [] })}
              options={[{ value: 'week', label: 'Esta semana' }, { value: 'date', label: 'Un día' }, { value: 'repeat', label: 'Cada semana' }]} />
            {d.hasDate && !d.repeatWeekdays.length && <input type="date" className="field" value={d.date} onChange={(e) => set({ date: e.target.value })} />}
            {d.repeatWeekdays.length > 0 && <WeekdayPicker value={d.repeatWeekdays} onChange={(repeatWeekdays) => set({ repeatWeekdays })} />}
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="No antes de"><input type="time" className="field" value={d.windowStart} onChange={(e) => set({ windowStart: e.target.value })} /></Field>
            <Field label="No después de"><input type="time" className="field" value={d.windowEnd} onChange={(e) => set({ windowEnd: e.target.value })} /></Field>
          </div>
          {!d.memberId ? (
            <Field label="¿Quién la hace?">
              <Segmented value={d.assignMode} onChange={(assignMode) => set({ assignMode })}
                options={[{ value: 'person', label: 'Elegir' }, { value: 'auto', label: 'Quien esté libre' }, { value: 'none', label: 'Sin asignar' }]} />
              {d.assignMode === 'person' && <MemberPicker members={carers} value={d.caregiverId} onChange={(caregiverId) => set({ caregiverId })} />}
              {d.assignMode === 'auto' && (
                <>
                  <p className="text-xs muted mb-2">Responsables (si no marcas ninguno, cualquier adulto). La app la pone en el hueco de quien tenga menos carga ese día.</p>
                  <div className="flex flex-wrap gap-2">
                    {carers.map((c) => {
                      const on = d.candidates.includes(c.id);
                      return (
                        <button type="button" key={c.id} className="chip !pl-1" aria-pressed={on} onClick={() => set({ candidates: on ? d.candidates.filter((x) => x !== c.id) : [...d.candidates, c.id] })}>
                          <Avatar member={c} size={26} /> {c.name}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {d.assignMode === 'none' && <p className="text-xs muted">Queda en «Sin asignar» hasta que la repartas tú o el organizador.</p>}
            </Field>
          ) : (
            <Field label="¿Quién la hace?" hint={isPet ? 'Si no eliges, la hace quien esté libre.' : undefined}>
              <MemberPicker members={isPet ? carers : sorted.filter((m) => m.kind === 'person')} value={d.caregiverId} allowNone noneLabel={isPet ? 'Quien esté libre' : 'Su dueño/a'} onChange={(caregiverId) => set({ caregiverId })} />
            </Field>
          )}
          <Toggle checked={d.splittable} onChange={(splittable) => set({ splittable })} label="Se puede partir en trozos" hint="Bloques de 25 a 90 min: más fácil empezar." />
          <Field label="Primer paso (opcional)" hint="La acción más pequeña para arrancar. Ayuda mucho con el TDAH.">
            <input className="field" value={d.firstStep} onChange={(e) => set({ firstStep: e.target.value })} placeholder="Sacar la tabla y el cuchillo" />
          </Field>
        </>
      )}

      {d.kind !== 'task' && (
        <>
          {member && <WithPicker d={d} set={set} owner={member} sorted={sorted} carers={otherCarers} />}
        </>
      )}

      {data.lists.length > 0 && (
        <Field label="Lista vinculada" hint="Quien se encargue la verá aquí y podrá ir tachando.">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!d.listId} onClick={() => set({ listId: undefined })}>Ninguna</button>
            {data.lists.map((l) => (
              <button type="button" key={l.id} className="chip" aria-pressed={d.listId === l.id} onClick={() => set({ listId: l.id })}>{l.icon} {l.name}</button>
            ))}
          </div>
        </Field>
      )}

      {d.kind === 'task' && d.title.trim() && d.durationMin > 0 && (
        <TaskSuggestion data={data} draft={d} editId={req.editId} pin={pin} setPin={setPin} />
      )}
      {!req.template && (
        <Toggle checked={d.saveAsTemplate} onChange={(saveAsTemplate) => set({ saveAsTemplate })} label="Guardar en la biblioteca" hint="Para reutilizarla otra vez con un toque." />
      )}

      {error && <p className="conflict font-semibold text-sm my-2">{error}</p>}
      <div className="flex gap-2 mt-4">
        {req.editId && <ConfirmButton onConfirm={del} confirmLabel="¿Borrar?"><Icon name="trash" size={18} /></ConfirmButton>}
        <button className="btn btn-primary flex-1" onClick={save}>{S.save}</button>
      </div>
    </div>
  );
}

/** «¿Va con alguien?»: elegir persona o mascota que va con el miembro. */
function WithPicker({ d, set, owner, sorted, carers }: {
  d: Draft;
  set: (p: Partial<Draft>) => void;
  owner: Member;
  sorted: Member[];
  carers: Member[];
}) {
  const adult = owner.canCare;
  const options = adult ? sorted.filter((m) => m.id !== owner.id) : carers;
  const chosen = d.withId && d.withId !== 'auto' ? options.find((m) => m.id === d.withId) : undefined;
  const showFallback = !!chosen && chosen.canCare;
  return (
    <Field
      label={adult ? '¿Va con alguien?' : `¿Quién va con ${owner.name}?`}
      hint={adult ? 'Puede ser una persona o una mascota. Aparecerá en la agenda de los dos.' : 'Si eliges a alguien, aparecerá en su agenda.'}
    >
      <div className="flex flex-wrap gap-2">
        {adult ? (
          <button type="button" className="chip" aria-pressed={!d.withId} onClick={() => set({ withId: undefined })}>Solo/a</button>
        ) : (
          <button type="button" className="chip" aria-pressed={d.withId === 'auto'} onClick={() => set({ withId: 'auto' })}>Quien esté libre</button>
        )}
        {options.map((m) => (
          <button type="button" key={m.id} className="chip !pl-1" aria-pressed={d.withId === m.id} onClick={() => set({ withId: m.id })}>
            <Avatar member={m} size={26} /> {m.name}
          </button>
        ))}
      </div>
      {showFallback && (
        <div className="mt-2">
          <Toggle checked={d.fallback} onChange={(fallback) => set({ fallback })} label={`Si ${chosen!.name} no puede, que vaya otra persona`} hint={d.fallback ? 'La app busca a otra persona libre.' : `Tiene que ser ${chosen!.name}: si está ocupado/a, saldrá un aviso en rojo.`} />
        </div>
      )}
    </Field>
  );
}

/** Dónde colocaría la app esta tarea. Es una sugerencia hasta que se acepta. */
function TaskSuggestion({ data, draft: d, editId, pin, setPin }: {
  data: HouseData; draft: Draft; editId?: string;
  pin: { date: string; start: string; end: string; doer: string } | null;
  setPin: (p: { date: string; start: string; end: string; doer: string } | null) => void;
}) {
  const today = nowIn(data.household.timezone).date;
  const sug = useMemo(() => {
    const id = editId ?? '__draft__';
    const recurring = d.repeatWeekdays.length > 0;
    const t: Task = {
      id, householdId: data.household.id, title: d.title, durationMin: d.durationMin, memberId: d.memberId,
      assigneeId: !d.memberId && d.assignMode !== 'person' ? undefined : d.caregiverId,
      autoAssign: !d.memberId && d.assignMode === 'auto',
      candidates: !d.memberId && d.assignMode === 'auto' && d.candidates.length ? d.candidates : undefined,
      date: !recurring && d.hasDate ? d.date : undefined, weekOf: !recurring && !d.hasDate ? startOfWeek(today) : undefined,
      repeatWeekdays: recurring ? d.repeatWeekdays : undefined, windowStart: d.windowStart, windowEnd: d.windowEnd,
      splittable: d.splittable, done: false,
    };
    const weekStart = startOfWeek(!recurring && d.hasDate ? d.date : today);
    const plan = buildWeek({ ...data, tasks: [...data.tasks.filter((x) => x.id !== id), t], weekStart, today });
    const block = plan.days.flatMap((x) => x.blocks).find((b) => b.sourceId === id);
    const pending = plan.pendingTasks.some((x) => x.id === id);
    return { block, pending };
  }, [data, d, editId, today]);

  if (sug.pending) return <p className="text-sm muted my-3">Quedará en «Sin asignar» hasta que alguien la reparta.</p>;
  if (!sug.block) return <p className="text-sm warn font-semibold my-3">Con estas condiciones no cabe esta semana. Prueba otro día, otra franja o menos duración.</p>;
  const b = sug.block;
  const doer = b.caregiverId ?? b.memberId;
  const who = data.members.find((m) => m.id === doer)?.name;
  const accepted = !!pin && pin.date === b.date && pin.start === fmt(b.start);
  return (
    <div className="rounded-2xl p-3 my-3" style={{ background: 'var(--brand-soft)' }}>
      <div className="eyebrow" style={{ color: 'var(--brand)' }}>{accepted ? 'Hora aceptada' : 'Sugerencia de la app'}</div>
      <div className="font-semibold mt-0.5 first-letter:uppercase">{dayLabel(b.date)} · <span className="mono">{fmt(b.start)}–{fmt(b.end)}</span>{who ? ` · ${who}` : ''}</div>
      {!d.repeatWeekdays.length && !d.splittable && (
        accepted ? (
          <button className="text-sm underline mt-1" onClick={() => setPin(null)}>Dejarla como sugerencia</button>
        ) : (
          <button className="btn btn-primary w-full mt-2" onClick={() => setPin({ date: b.date, start: fmt(b.start), end: fmt(b.end), doer })}><Icon name="check" size={18} /> Aceptar esta hora</button>
        )
      )}
      {!accepted && <p className="text-xs muted mt-1.5">Si no la aceptas, saldrá como sugerencia en la agenda y podrás aceptarla luego.</p>}
    </div>
  );
}
