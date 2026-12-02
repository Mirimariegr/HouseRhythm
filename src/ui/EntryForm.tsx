import { useMemo, useState } from 'react';
import type { Commitment, HouseData, Routine, Task, Template } from '../core/model';
import { uid } from '../core/ids';
import { ACTIVITY_ICONS, CATEGORIES } from '../core/library';
import { fmt, isValidTime, startOfWeek, toMin } from '../core/time';
import { S } from '../i18n';
import { remove, upsert } from '../store';
import { ConfirmButton, Field, IconPicker, MemberPicker, Segmented, Sheet, Toggle, WeekdayPicker } from './controls';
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
}

function addMin(t: string, m: number) {
  return fmt((toMin(t) + m) % (24 * 60));
}

function fromRequest(req: EntryRequest, data: HouseData, fallbackDate: string): Draft {
  const base: Draft = {
    kind: req.kind ?? 'commitment', memberId: req.memberId, title: req.title ?? '', icon: req.icon, listId: req.listId, date: req.date ?? fallbackDate,
    start: '09:00', end: '10:00', repeatWeekly: false, travelBefore: 0, travelAfter: 0, needsCare: false,
    weekdays: [], durationMin: 30, hasDate: false, repeatWeekdays: [], windowStart: '08:00', windowEnd: '21:00',
    splittable: false, firstStep: '', saveAsTemplate: false,
  };
  const pet = (id?: string) => data.members.find((m) => m.id === id)?.kind === 'pet';
  if (req.editId) {
    const c = data.commitments.find((x) => x.id === req.editId);
    if (c) return { ...base, kind: 'commitment', memberId: c.memberId, title: c.title, icon: c.icon, date: c.date, start: c.start, end: c.end, repeatWeekly: c.repeatWeekly, travelBefore: c.travelBefore, travelAfter: c.travelAfter, needsCare: !!c.needsCare, caregiverId: c.caregiverId, templateId: c.templateId };
    const r = data.routines.find((x) => x.id === req.editId);
    if (r) return { ...base, kind: 'routine', memberId: r.memberId, title: r.title, icon: r.icon, start: r.start, end: r.end, weekdays: r.weekdays, needsCare: r.needsCare, caregiverId: r.preferredCaregiverId };
    const t = data.tasks.find((x) => x.id === req.editId);
    if (t) return { ...base, kind: 'task', memberId: t.memberId, title: t.title, icon: t.icon, durationMin: t.durationMin, hasDate: !!t.date, date: t.date ?? base.date, repeatWeekdays: t.repeatWeekdays ?? [], windowStart: t.windowStart, windowEnd: t.windowEnd, splittable: !!t.splittable, firstStep: t.firstStep ?? '', caregiverId: t.assigneeId, listId: t.listId };
  }
  if (req.template) {
    const tp = req.template;
    const start = tp.start ?? base.start;
    const end = tp.end ?? addMin(start, tp.durationMin ?? 60);
    return {
      ...base, kind: tp.kind, title: tp.displayTitle, icon: tp.icon, start, end,
      memberId: tp.memberId ?? req.memberId, travelBefore: tp.travelBefore, travelAfter: tp.travelAfter,
      needsCare: tp.needsCare || pet(tp.memberId ?? req.memberId), durationMin: tp.durationMin ?? 30, templateId: tp.id,
    };
  }
  return { ...base, needsCare: pet(req.memberId) };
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
      <button className="btn btn-primary" onClick={() => onPick(undefined)}>✏️ Algo nuevo, en blanco</button>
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
  const [d, setD] = useState<Draft>(() => fromRequest(req, data, defaultDate));
  const [error, setError] = useState('');
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const member = d.memberId ? byId.get(d.memberId) : undefined;
  const isPet = member?.kind === 'pet';
  const overnight = d.kind === 'commitment' && isValidTime(d.start) && isValidTime(d.end) && toMin(d.end) <= toMin(d.start);
  const hid = data.household.id;
  const otherCarers = useMemo(() => carers.filter((c) => c.id !== d.memberId), [carers, d.memberId]);

  const save = () => {
    if (!d.title.trim()) return setError('Ponle un nombre.');
    if (d.kind !== 'task' && !d.memberId) return setError('Elige para quién es.');
    if (d.kind !== 'task' && (!isValidTime(d.start) || !isValidTime(d.end))) return setError('Revisa las horas.');
    if (d.kind === 'routine' && toMin(d.end) <= toMin(d.start)) return setError('La rutina tiene que terminar después de empezar.');
    if (d.kind === 'task' && (!(d.durationMin > 0) || toMin(d.windowEnd) <= toMin(d.windowStart))) return setError('Revisa la duración y la franja.');

    const id = req.editId ?? uid(d.kind.slice(0, 3));
    const title = d.title.trim();
    // Si se ha cambiado el tipo al editar, se borra el original.
    if (req.editId) {
      const oldColl = data.commitments.some((x) => x.id === id) ? 'commitments' : data.routines.some((x) => x.id === id) ? 'routines' : 'tasks';
      const newColl = d.kind === 'commitment' ? 'commitments' : d.kind === 'routine' ? 'routines' : 'tasks';
      if (oldColl !== newColl) remove(oldColl, id);
    }
    if (d.kind === 'commitment') {
      const old = data.commitments.find((x) => x.id === id);
      upsert<Commitment>('commitments', {
        ...old, id, householdId: hid, memberId: d.memberId!, title, icon: d.icon, date: d.date, start: d.start, end: d.end,
        repeatWeekly: d.repeatWeekly, travelBefore: d.travelBefore, travelAfter: d.travelAfter,
        needsCare: d.needsCare, caregiverId: d.needsCare ? d.caregiverId : undefined, templateId: d.templateId,
      });
    } else if (d.kind === 'routine') {
      const old = data.routines.find((x) => x.id === id);
      upsert<Routine>('routines', {
        ...old, id, householdId: hid, memberId: d.memberId!, title, icon: d.icon, start: d.start, end: d.end,
        weekdays: d.weekdays, needsCare: d.needsCare, preferredCaregiverId: d.needsCare ? d.caregiverId : undefined,
      });
    } else {
      const old = data.tasks.find((x) => x.id === id);
      const recurring = d.repeatWeekdays.length > 0;
      upsert<Task>('tasks', {
        done: false, ...old, id, householdId: hid, title, icon: d.icon, memberId: d.memberId, assigneeId: d.caregiverId,
        durationMin: d.durationMin, date: !recurring && d.hasDate ? d.date : undefined,
        weekOf: !recurring && !d.hasDate ? startOfWeek(d.date) : undefined,
        repeatWeekdays: recurring ? d.repeatWeekdays : undefined,
        windowStart: d.windowStart, windowEnd: d.windowEnd, splittable: d.splittable, firstStep: d.firstStep || undefined,
        listId: d.listId,
      });
    }
    if (d.saveAsTemplate) {
      upsert<Template>('templates', {
        id: uid('tpl'), householdId: hid, kind: d.kind, category: 'otros', name: title, displayTitle: title, icon: d.icon,
        start: d.kind === 'task' ? undefined : d.start, end: d.kind === 'task' ? undefined : d.end,
        durationMin: d.kind === 'task' ? d.durationMin : undefined, memberId: d.memberId, aliases: [],
        travelBefore: d.travelBefore, travelAfter: d.travelAfter, needsCare: d.needsCare,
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
      <Segmented value={d.kind} onChange={(kind) => set({ kind })} options={(['commitment', 'routine', 'task'] as const).map((k) => ({ value: k, label: S.kinds[k] }))} />
      <p className="text-xs muted -mt-1 mb-3">{S.kindHelp[d.kind]}</p>

      <Field label={d.kind === 'task' ? 'De quién es (opcional)' : '¿Para quién?'}>
        <MemberPicker members={sorted} value={d.memberId} allowNone={d.kind === 'task'} noneLabel="De la casa"
          onChange={(memberId) => set({ memberId, needsCare: byId.get(memberId ?? '')?.kind === 'pet' ? true : d.kind === 'task' ? false : d.needsCare })} />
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
          <Field label="Empieza"><input type="time" className="field" value={d.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="Termina"><input type="time" className="field" value={d.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
      )}
      {overnight && <p className="text-xs warn -mt-2 mb-3">Termina al día siguiente (turno de noche).</p>}

      {d.kind === 'commitment' && (
        <>
          <Field label="Día"><input type="date" className="field" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Toggle checked={d.repeatWeekly} onChange={(repeatWeekly) => set({ repeatWeekly })} label="Se repite cada semana" />
          <div className="grid grid-cols-2 gap-2 mt-2">
            <Field label="Ir (min)"><input type="number" min={0} step={5} className="field" value={d.travelBefore} onChange={(e) => set({ travelBefore: Number(e.target.value) || 0 })} /></Field>
            <Field label="Volver (min)"><input type="number" min={0} step={5} className="field" value={d.travelAfter} onChange={(e) => set({ travelAfter: Number(e.target.value) || 0 })} /></Field>
          </div>
        </>
      )}

      {d.kind === 'routine' && (
        <Field label="Qué días" hint="Sin marcar ninguno = todos los días.">
          <WeekdayPicker value={d.weekdays} onChange={(weekdays) => set({ weekdays })} />
        </Field>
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
          <Field label="¿Quién la hace?" hint={isPet ? 'Si no eliges, la hace quien esté libre.' : undefined}>
            <MemberPicker members={isPet || !d.memberId ? carers : sorted.filter((m) => m.kind === 'person')} value={d.caregiverId} allowNone noneLabel={isPet || !d.memberId ? 'Quien esté libre' : 'Su dueño/a'} onChange={(caregiverId) => set({ caregiverId })} />
          </Field>
          {data.lists.length > 0 && (
            <Field label="Lista vinculada" hint="Quien haga la tarea verá la lista y podrá tacharla.">
              <div className="flex flex-wrap gap-2">
                <button type="button" className="chip" aria-pressed={!d.listId} onClick={() => set({ listId: undefined })}>Ninguna</button>
                {data.lists.map((l) => (
                  <button type="button" key={l.id} className="chip" aria-pressed={d.listId === l.id} onClick={() => set({ listId: l.id })}>{l.icon} {l.name}</button>
                ))}
              </div>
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
          <Toggle checked={d.needsCare} onChange={(needsCare) => set({ needsCare })} label="Necesita a alguien" hint={isPet ? 'Alguien tiene que estar con ' + member?.name : 'La app busca quién está libre.'} />
          {d.needsCare && (
            <Field label="Responsable preferido" hint="Si está ocupado, la app busca a otra persona libre y avisa si no hay nadie.">
              <MemberPicker members={otherCarers} value={d.caregiverId} allowNone noneLabel="Quien esté libre" onChange={(caregiverId) => set({ caregiverId })} />
            </Field>
          )}
        </>
      )}

      {!req.template && (
        <Toggle checked={d.saveAsTemplate} onChange={(saveAsTemplate) => set({ saveAsTemplate })} label="Guardar en la biblioteca" hint="Para reutilizarla otra vez con un toque." />
      )}

      {error && <p className="conflict font-semibold text-sm my-2">{error}</p>}
      <div className="flex gap-2 mt-4">
        {req.editId && <ConfirmButton onConfirm={del} confirmLabel="¿Borrar?">🗑️</ConfirmButton>}
        <button className="btn btn-primary flex-1" onClick={save}>{S.save}</button>
      </div>
    </div>
  );
}
