import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CheckItem, ChecklistMode, Commitment, HouseData, Member, Routine, Task, Template } from '../core/model';
import { uid } from '../core/ids';
import { useFeatures } from './features';
import { ACTIVITY_ICONS, defaultIcon } from '../core/library';
import { firstOnOrAfter, fmt, isValidTime, nowIn, startOfWeek, toMin, weekday } from '../core/time';
import { buildWeek } from '../core/planner/buildWeek';
import { dayLabel, t, t as tx } from '../i18n';
import { S } from '../i18n';
import { remove, upsert, removeMany } from '../store';
import { Avatar, ConfirmButton, Field, IconPicker, MemberPicker, Segmented, Sheet, Toggle, WeekdayPicker } from './controls';
import { Icon } from './icons';
import { NumberInput } from './NumberInput';
import { useMembers, useUi, type EntryKind, type EntryRequest } from './ctx';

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
  interruptible: boolean;
  interruptibleDays: number[];
  /** Hasta cuándo se repite (cursos, clases que terminan). */
  endDate: string;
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
  checklist: CheckItem[];
  checklistMode: ChecklistMode;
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
    start: req.start ?? '', end: req.start ? addMin(req.start, 60) : '', repeatWeekly: false, travelBefore: 0, travelAfter: 0, interruptible: false, interruptibleDays: [], endDate: '', checklist: [], checklistMode: 'reset', needsCare: false,
    weekdays: [], durationMin: 30, hasDate: !!req.date && !req.editId && !req.weekOnly, repeatWeekdays: [], windowStart: '08:00', windowEnd: '21:00',
    splittable: false, firstStep: '', saveAsTemplate: false, fallback: req.kind === 'routine',
    repeat: req.kind === 'routine' ? 'daily' : 'once', assignMode: 'none', candidates: [],
  };
  const pet = (id?: string) => data.members.find((m) => m.id === id)?.kind === 'pet';
  if (req.editId) {
    const c = data.commitments.find((x) => x.id === req.editId);
    if (c) return { ...base, kind: 'commitment', memberId: c.memberId, title: c.title, icon: c.icon, date: c.date, start: c.start, end: c.end, repeatWeekly: c.repeatWeekly, travelBefore: c.travelBefore, travelAfter: c.travelAfter, interruptible: !!c.interruptible, interruptibleDays: c.interruptibleDays ?? [], endDate: c.endDate ?? '', needsCare: !!c.needsCare, caregiverId: c.caregiverId, withId: c.needsCare ? c.caregiverId ?? 'auto' : undefined, fallback: !c.caregiverFixed, templateId: c.templateId, listId: c.listId, checklist: c.checklist ?? [], checklistMode: c.checklistMode ?? 'reset',
      repeat: !c.repeatWeekly ? 'once' : c.weekdays?.length === 7 ? 'daily' : 'weekly', weekdays: c.weekdays?.length ? c.weekdays : [weekday(c.date)] };
    const r = data.routines.find((x) => x.id === req.editId);
    if (r) return { ...base, endDate: r.validTo ?? '', kind: 'routine', memberId: r.memberId, title: r.title, icon: r.icon, start: r.start, end: r.end, weekdays: r.weekdays, needsCare: r.needsCare, caregiverId: r.preferredCaregiverId, withId: r.needsCare ? r.preferredCaregiverId ?? 'auto' : undefined, fallback: !r.caregiverFixed, listId: r.listId, checklist: r.checklist ?? [], checklistMode: r.checklistMode ?? 'reset',
      repeat: r.weekdays.length === 0 || r.weekdays.length === 7 ? 'daily' : 'weekly' };
    const t = data.tasks.find((x) => x.id === req.editId);
    if (t) return { ...base, kind: 'task', memberId: t.memberId, title: t.title, icon: t.icon, durationMin: t.durationMin, hasDate: !!t.date, date: t.date ?? base.date, repeatWeekdays: t.repeatWeekdays ?? [], windowStart: t.windowStart, windowEnd: t.windowEnd, splittable: !!t.splittable, firstStep: t.firstStep ?? '', caregiverId: t.assigneeId, listId: t.listId, checklist: t.checklist ?? [], checklistMode: t.checklistMode ?? 'reset',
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
  const dirty = useRef(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => { dirty.current = false; setAsking(false); }, [req]);
  // Cerrar con datos a medio rellenar: preguntar antes de perderlos.
  const tryClose = useCallback(() => { if (dirty.current) setAsking(true); else onClose(); }, [onClose]);
  return (
    <Sheet open={!!req} onClose={tryClose} title={editing ? S.edit : tx('Añadir')}>
      {req && <Form key={JSON.stringify(req)} req={req} data={data} defaultDate={defaultDate} onDone={() => { dirty.current = false; onClose(); }} onDirty={(v) => { dirty.current = v; }} />}
      {asking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: 'rgba(12, 17, 15, 0.45)' }} role="alertdialog" aria-modal="true" aria-label={t('¿Descartar cambios?')}>
          <div className="card p-5 w-full max-w-sm flex flex-col gap-3">
            <p className="display text-xl font-bold">{t('¿Descartar cambios?')}</p>
            <p className="text-sm muted">{t('Has empezado a rellenar esto. Si cierras, se pierde.')}</p>
            <button className="btn btn-primary" autoFocus onClick={() => setAsking(false)}>{t('Seguir editando')}</button>
            <button className="btn btn-ghost conflict" onClick={() => { setAsking(false); dirty.current = false; onClose(); }}>{t('Descartar')}</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Lo que aporta una actividad de la biblioteca al borrador. */
function templatePatch(tp: Template, d: Draft, data: HouseData): Partial<Draft> {
  const pet = (id?: string) => data.members.find((m) => m.id === id)?.kind === 'pet';
  const memberId = tp.memberId ?? d.memberId;
  const start = tp.start ?? d.start;
  const end = tp.end ?? (start && isValidTime(start) ? addMin(start, tp.durationMin ?? 60) : d.end);
  const care = tp.needsCare || pet(memberId);
  return {
    kind: tp.kind, title: tp.displayTitle, icon: tp.icon, start, end, memberId,
    travelBefore: tp.travelBefore, travelAfter: tp.travelAfter, durationMin: tp.durationMin ?? d.durationMin, templateId: tp.id,
    withId: care ? 'auto' : undefined, needsCare: care, fallback: tp.kind === 'routine',
    repeat: tp.kind === 'routine' ? 'daily' : d.repeat,
    listId: d.listId ?? (/compra/i.test(tp.name) ? data.lists[0]?.id : undefined),
  };
}

const DURATIONS: [number, string][] = [[30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h']];

function Form({ req, data, defaultDate, onDone, onDirty }: { req: EntryRequest; data: HouseData; defaultDate: string; onDone: () => void; onDirty?: (dirty: boolean) => void }) {
  const { sorted, byId, carers } = useMembers(data);
  const [confirmDup, setConfirmDup] = useState(false);
  const [pin, setPin] = useState<{ date: string; start: string; end: string; doer: string } | null>(null);
  const features = useFeatures();
  const [d, setD] = useState<Draft>(() => fromRequest(req, data, defaultDate));
  const [initial] = useState(() => JSON.stringify(d));
  useEffect(() => { onDirty?.(JSON.stringify(d) !== initial); }, [d, initial, onDirty]);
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
    if (!d.title.trim()) return setError(tx('Ponle un nombre.'));
    if (d.kind !== 'task' && !d.memberId) return setError(tx('Elige para quién es.'));
    if (d.kind !== 'task' && (!d.start || !d.end)) return setError(tx('Pon la hora de inicio y de fin.'));
    if (d.kind !== 'task' && (!isValidTime(d.start) || !isValidTime(d.end))) return setError(tx('Revisa las horas.'));
    if (d.kind !== 'task' && d.repeat !== 'once' && toMin(d.end) <= toMin(d.start) && !byId.get(d.memberId ?? '')?.canCare) return setError(tx('Tiene que terminar después de empezar.'));
    if (d.kind === 'task' && (!(d.durationMin > 0) || toMin(d.windowEnd) <= toMin(d.windowStart))) return setError(tx('Revisa la duración y la franja.'));

    if (d.kind !== 'task' && d.repeat === 'weekly' && d.weekdays.length === 0) return setError(tx('Elige qué días se repite.'));
    if (d.kind !== 'task' && d.repeat !== 'once' && d.endDate && d.endDate < d.date) return setError(tx('«Hasta» es antes de «Desde».'));
    // Horario fijo → por dentro: una vez o repetido por un adulto = compromiso; repetido de mascota o peque = rutina.
    {
      const own = byId.get(d.memberId ?? '');
      const comp = d.withId && d.withId !== 'auto' ? byId.get(d.withId) : undefined;
      const blockOwner = own?.canCare && comp && !comp.canCare ? comp : own;
      if (d.kind !== 'task') d.kind = d.repeat !== 'once' && blockOwner && !blockOwner.canCare ? 'routine' : 'commitment';
    }
    // «Desde» salta al primer día marcado (un plan semanal no aparece en un día no marcado).
    if (d.kind !== 'task' && d.repeat === 'weekly') d.date = firstOnOrAfter(d.date, d.weekdays);
    if (!d.icon) d.icon = defaultIcon(d.title, d.kind);
    // Aviso de duplicados (solo al crear).
    if (!req.editId && !confirmDup) {
      const dup = findDuplicate(data, d);
      if (dup) {
        setConfirmDup(true);
        return setError(tx('Ya existe «{dup}». Pulsa otra vez «Guardar igualmente» si de verdad quieres otro.', { dup }));
      }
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
        endDate: d.repeat !== 'once' && d.endDate ? d.endDate : undefined,
        travelBefore: d.travelBefore, travelAfter: d.travelAfter, interruptible: d.interruptible && member?.kind === 'person' && member.canCare ? true : undefined,
        interruptibleDays: (() => {
          if (!d.interruptible || d.repeat === 'once') return undefined;
          const all = d.repeat === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : d.weekdays;
          const days = d.interruptibleDays.filter((x) => all.includes(x));
          return days.length && days.length < all.length ? days : undefined;
        })(),
        needsCare: care.needsCare, caregiverId: care.caregiverId, caregiverFixed: care.caregiverFixed, templateId: d.templateId, listId: d.listId, checklist: d.checklist.length ? d.checklist : undefined, checklistMode: d.checklist.length ? d.checklistMode : undefined,
      });
    } else if (d.kind === 'routine') {
      const old = data.routines.find((x) => x.id === id);
      upsert<Routine>('routines', {
        ...old, id, householdId: hid, memberId: care.memberId, title, icon: d.icon, start: d.start, end: d.end,
        validTo: d.endDate || undefined,
        weekdays: d.repeat === 'daily' ? [] : d.weekdays, needsCare: care.needsCare, preferredCaregiverId: care.caregiverId, caregiverFixed: care.caregiverFixed, listId: d.listId, checklist: d.checklist.length ? d.checklist : undefined, checklistMode: d.checklist.length ? d.checklistMode : undefined,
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
        listId: d.listId, checklist: d.checklist.length ? d.checklist : undefined, checklistMode: d.checklist.length ? d.checklistMode : undefined,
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
    const coll = data.commitments.some((x) => x.id === req.editId) ? 'commitments' : data.routines.some((x) => x.id === req.editId) ? 'routines' : 'tasks';
    removeMany([{ coll, id: req.editId }], tx('«{title}» borrado', { title: d.title }));
    onDone();
  };

  const isTask = d.kind === 'task';
  const [lib, setLib] = useState(false);
  const ui = useUi();
  const q = d.title.trim().toLowerCase();
  const suggestions = useMemo(() => {
    if (req.editId || req.template) return [];
    const all = data.templates.filter((t) => (isTask ? t.kind === 'task' : t.kind !== 'task'));
    return (q ? all.filter((t) => t.name.toLowerCase().includes(q) || t.displayTitle.toLowerCase().includes(q)) : all).slice(0, 10);
  }, [data.templates, q, isTask, req.editId, req.template]);
  const dur = d.start && d.end && isValidTime(d.start) && isValidTime(d.end) ? (toMin(d.end) - toMin(d.start) + 1440) % 1440 : 0;
  const needsCompany = member && !member.canCare;

  return (
    <div className="flex flex-col">
      {/* 1. Qué */}
      <div className="flex gap-2 items-center mb-2">
        <details className="relative shrink-0">
          <summary className="list-none w-12 h-12 rounded-2xl flex items-center justify-center text-2xl cursor-pointer" style={{ background: 'var(--bg-deep)' }} aria-label={t('Elegir icono')}>
            {d.icon ?? <Icon name="plus" size={18} />}
          </summary>
          <div className="absolute z-10 mt-2 w-80 card p-2 max-h-72 overflow-y-auto"><IconPicker value={d.icon} options={ACTIVITY_ICONS} onChange={(icon) => set({ icon })} /></div>
        </details>
        <input id="entry-title" className="field !min-h-12 text-[17px] font-semibold" value={d.title} autoFocus={!req.editId}
          onChange={(e) => set({ title: e.target.value })} placeholder={isTask ? tx('¿Qué hay que hacer?') : tx('¿Qué es? Gimnasio, médico…')} />
      </div>
      {!req.editId && !req.template && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 mb-3">
          <button type="button" className="chip text-sm shrink-0 font-semibold" onClick={() => setLib(true)}>{t('📚 Biblioteca')}</button>
          {suggestions.map((t) => (
            <button type="button" key={t.id} className="chip text-sm shrink-0" onClick={() => set(templatePatch(t, d, data))}>
              {t.icon} {t.name}{t.start && t.end ? <span className="muted text-xs mono">{t.start}–{t.end}</span> : null}
            </button>
          ))}
        </div>
      )}
      <Sheet open={lib} onClose={() => setLib(false)} title={t('Biblioteca')}>
        <p className="text-sm muted mb-3">{t('Toca una para rellenar el formulario. Con el lápiz la cambias o la borras.')}</p>
        <div className="flex flex-col gap-2">
          {data.templates.map((t) => (
            <div key={t.id} className="card p-2.5 flex items-center gap-3">
              <button type="button" className="min-w-0 flex-1 text-left flex items-center gap-3" onClick={() => { set(templatePatch(t, d, data)); setLib(false); }}>
                <span className="text-2xl">{t.icon ?? defaultIcon(t.name, t.kind)}</span>
                <span className="min-w-0">
                  <span className="block font-semibold">{t.name}</span>
                  <span className="block text-xs muted">{S.kinds[t.kind]} · {t.start && t.end ? `${t.start}–${t.end}` : `${t.durationMin ?? '?'} min`}</span>
                </span>
              </button>
              <button type="button" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: 'var(--bg-deep)' }} aria-label={`Editar ${t.name}`} onClick={() => ui.openTemplate(t)}><Icon name="edit" size={16} /></button>
            </div>
          ))}
          <button type="button" className="btn btn-ghost mt-1" onClick={() => ui.openTemplate()}>{t('+ Nueva actividad')}</button>
        </div>
      </Sheet>

      <Segmented value={isTask ? 'task' : 'fixed'} onChange={(k) => set({ kind: k === 'task' ? 'task' : 'commitment' })}
        options={[{ value: 'fixed', label: tx('Horario fijo') }, { value: 'task', label: tx('Tarea (sin hora)') }]} />

      {/* 2. Quién */}
      <Field label={isTask ? tx('¿De quién es?') : tx('¿Para quién?')}>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4">
          {isTask && <button type="button" className="chip shrink-0" aria-pressed={!d.memberId} onClick={() => set({ memberId: undefined })}>{t('De la casa')}</button>}
          {sorted.map((m) => (
            <button type="button" key={m.id} className="chip !pl-1 shrink-0" aria-pressed={d.memberId === m.id}
              onClick={() => set({ memberId: m.id, withId: m.canCare ? undefined : 'auto', caregiverId: isTask ? d.caregiverId : undefined })}>
              <Avatar member={m} size={26} /> {m.name}
            </button>
          ))}
        </div>
      </Field>

      {/* 3. Cuándo */}
      {!isTask ? (
        <section className="panel p-3 mb-3">
          <Segmented value={d.repeat} onChange={(repeat) => set({ repeat })}
            options={[{ value: 'once', label: tx('Una vez') }, { value: 'weekly', label: tx('Cada semana') }, { value: 'daily', label: tx('Cada día') }]} />
          {d.repeat === 'weekly' && <WeekdayPicker value={d.weekdays} onChange={(weekdays) => set({ weekdays })} />}
          <div className={d.repeat === 'once' ? '' : 'grid grid-cols-2 gap-2'}>
            <label className="block text-xs font-semibold mt-3 min-w-0">{d.repeat === 'once' ? tx('Día') : tx('Desde')}
              <input type="date" className="field mt-1" value={d.date} onChange={(e) => set({ date: e.target.value || d.date })} />
            </label>
            {d.repeat !== 'once' && (
              <label className="block text-xs font-semibold mt-3 min-w-0">{t('Hasta')} <span className="muted font-normal">(opcional)</span>
                <input type="date" className="field mt-1" value={d.endDate} min={d.date} onChange={(e) => set({ endDate: e.target.value })} />
              </label>
            )}
          </div>
          {d.repeat !== 'once' && (
            <p className="text-sm font-semibold mt-1.5 first-letter:uppercase" style={{ color: 'var(--brand)' }}>
              {d.repeat === 'weekly' && d.weekdays.length === 0 ? tx('Marca qué días se repite') : tx('Empieza el {v0}', { v0: dayLabel(firstOnOrAfter(d.date, d.repeat === 'weekly' ? d.weekdays : [])) })}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 mt-3">
            <label className="text-xs font-semibold min-w-0">{t('Empieza *')}
              <input type="time" className="field mt-1 mono" required value={d.start}
                onChange={(e) => set({ start: e.target.value, end: e.target.value && isValidTime(e.target.value) ? addMin(e.target.value, dur || d.durationMin || 60) : d.end })} />
            </label>
            <label className="text-xs font-semibold min-w-0">{t('Termina *')}
              <input type="time" className="field mt-1 mono" required value={d.end} onChange={(e) => set({ end: e.target.value })} />
            </label>
          </div>
          <div className="flex gap-1.5 flex-wrap mt-2">
            {DURATIONS.map(([m, label]) => (
              <button type="button" key={m} className="chip text-sm" aria-pressed={dur === m} disabled={!d.start}
                onClick={() => d.start && isValidTime(d.start) && set({ end: addMin(d.start, m) })}>{label}</button>
            ))}
          </div>
          {overnight && <p className="text-xs warn mt-2">{tx('Termina al día siguiente (turno de noche).')}</p>}
          <div className="text-xs font-semibold mt-3 mb-1">{t('¿Hay que desplazarse?')} <span className="muted font-normal">{t('El trayecto también se bloquea en la agenda.')}</span></div>
          {(['travelBefore', 'travelAfter'] as const).map((k) => (
            <div key={k} className="flex items-center gap-1.5 flex-wrap mt-1">
              <span className="text-xs w-12 muted">{k === 'travelBefore' ? tx('Ida') : tx('Vuelta')}</span>
              {[0, 10, 15, 20, 30, 45].map((m) => (
                <button type="button" key={m} className="chip text-sm !min-h-8 !px-2.5" aria-pressed={d[k] === m} onClick={() => set({ [k]: m } as Partial<Draft>)}>{m === 0 ? tx('No') : `${m}′`}</button>
              ))}
              {![0, 10, 15, 20, 30, 45].includes(d[k]) && <span className="chip text-sm !min-h-8" aria-pressed>{d[k]}′</span>}
            </div>
          ))}
          {(d.travelBefore > 0 || d.travelAfter > 0) && d.start && d.end && isValidTime(d.start) && isValidTime(d.end) && (
            <p className="text-xs muted mt-1.5">{t('Sales a las')} <b className="mono">{addMin(d.start, -d.travelBefore)}</b> {t('y vuelves a las')} <b className="mono">{addMin(d.end, d.travelAfter)}</b>.</p>
          )}
          {d.kind === 'commitment' && member?.kind === 'person' && member.canCare && (
            <div className="mt-3">
              <Toggle checked={d.interruptible} onChange={(interruptible) => set({ interruptible })} label={t('Interrumpible (trabajo en casa)')}
                hint={t('Si nadie más puede, la app mete aquí pausas cortas (hasta 30 min) para un paseo o acompañar a alguien.')} />
              {d.interruptible && d.repeat !== 'once' && (() => {
                const all = d.repeat === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0].filter((x) => d.weekdays.includes(x));
                if (all.length < 2) return null;
                const sel = d.interruptibleDays.filter((x) => all.includes(x));
                const toggle = (w: number) => {
                  const cur = sel.length ? sel : all;
                  const next = cur.includes(w) ? cur.filter((x) => x !== w) : [...cur, w];
                  if (next.length === 0) return set({ interruptible: false, interruptibleDays: [] });
                  set({ interruptibleDays: next.length === all.length ? [] : next });
                };
                return (
                  <div className="mt-2">
                    <div className="text-xs font-semibold mb-1.5">{t('¿Qué días es en casa?')}</div>
                    <div className="flex gap-1.5 flex-wrap">
                      {all.map((w) => (
                        <button type="button" key={w} className="chip text-sm !min-h-8 !px-2.5" aria-pressed={!sel.length || sel.includes(w)} aria-label={S.weekdaysLong[w]} onClick={() => toggle(w)}>{S.weekdaysShort[w]}</button>
                      ))}
                    </div>
                    <p className="text-xs muted mt-1">{sel.length ? tx('Solo {v0}. Los demás días no se interrumpe.', { v0: sel.map((w) => S.weekdaysLong[w]).join(', ') }) : tx('Todos los días que se repite. Toca los días que vas a la oficina para quitarlos.')}</p>
                  </div>
                );
              })()}
            </div>
          )}
        </section>
      ) : (
        <section className="panel p-3 mb-3">
          <div className="text-xs font-semibold mb-1.5">{t('¿Cuánto se tarda?')}</div>
          <div className="flex gap-1.5 flex-wrap items-center">
            {[15, 30, 45, 60, 90].map((m) => (
              <button type="button" key={m} className="chip text-sm" aria-pressed={d.durationMin === m} onClick={() => set({ durationMin: m })}>{m}{t(' min')}</button>
            ))}
            <NumberInput aria-label={t('Otra duración en minutos')} className="field !w-20 !min-h-9" value={d.durationMin} fallback={30} onValue={(durationMin) => set({ durationMin })} />
          </div>
          <div className="text-xs font-semibold mt-3 mb-1.5">{t('¿Cuándo?')}</div>
          <Segmented value={d.repeatWeekdays.length ? 'repeat' : d.hasDate ? 'date' : 'week'} onChange={(v) => set({ hasDate: v === 'date', repeatWeekdays: v === 'repeat' ? [1, 2, 3, 4, 5] : [] })}
            options={[{ value: 'date', label: tx('Un día') }, { value: 'week', label: tx('Esa semana') }, { value: 'repeat', label: tx('Cada semana') }]} />
          {d.hasDate && !d.repeatWeekdays.length && <input type="date" className="field" value={d.date} onChange={(e) => set({ date: e.target.value })} />}
          {d.repeatWeekdays.length > 0 && <WeekdayPicker value={d.repeatWeekdays} onChange={(repeatWeekdays) => set({ repeatWeekdays })} />}
          <div className="text-xs font-semibold mt-3 mb-1.5">{t('¿Quién la hace?')}</div>
          {!d.memberId ? (
            <>
              <Segmented value={d.assignMode} onChange={(assignMode) => set({ assignMode })}
                options={[{ value: 'person', label: tx('Elegir') }, { value: 'auto', label: tx('Quien esté libre') }, { value: 'none', label: tx('Sin asignar') }]} />
              {d.assignMode === 'person' && <MemberPicker members={carers} value={d.caregiverId} onChange={(caregiverId) => set({ caregiverId })} />}
              {d.assignMode === 'auto' && (
                <div className="flex flex-wrap gap-2">
                  <span className="text-xs muted w-full">{tx('Entre (si no marcas a nadie, cualquier adulto):')}</span>
                  {carers.map((c) => {
                    const on = d.candidates.includes(c.id);
                    return (
                      <button type="button" key={c.id} className="chip !pl-1" aria-pressed={on} onClick={() => set({ candidates: on ? d.candidates.filter((x) => x !== c.id) : [...d.candidates, c.id] })}>
                        <Avatar member={c} size={26} /> {c.name}
                      </button>
                    );
                  })}
                </div>
              )}
              {d.assignMode === 'none' && <p className="text-xs muted">{t('Queda en «Sin asignar» hasta que la repartas tú o el organizador.')}</p>}
            </>
          ) : (
            <MemberPicker members={isPet ? carers : sorted.filter((m) => m.kind === 'person')} value={d.caregiverId} allowNone noneLabel={isPet ? tx('Quien esté libre') : tx('Su dueño/a')} onChange={(caregiverId) => set({ caregiverId })} />
          )}
        </section>
      )}

      {/* Con quién va: a la vista si el miembro necesita compañía */}
      {!isTask && member && needsCompany && <WithPicker d={d} set={set} owner={member} sorted={sorted} carers={otherCarers} />}

      {isTask && (
        <section className="panel p-3 mb-3">
          <div className="text-xs font-semibold mb-1.5">{t('¿Entre qué horas se puede hacer?')} <span className="muted font-normal">{t('Si hay que ir a algún sitio, pon su hora de cierre.')}</span></div>
          <div className="flex items-center gap-2">
            <input type="time" className="field mono" aria-label={t('No antes de')} value={d.windowStart} onChange={(e) => set({ windowStart: e.target.value })} />
            <span className="muted text-sm">a</span>
            <input type="time" className="field mono" aria-label={t('Hora límite')} value={d.windowEnd} onChange={(e) => set({ windowEnd: e.target.value })} />
          </div>
          <div className="flex gap-1.5 flex-wrap mt-2">
            {[[tx('Mañana'), '09:00', '14:00'], ['Tarde', '16:00', '20:00'], [tx('Hasta las 14'), '08:00', '14:00'], [tx('Hasta las 20'), '08:00', '20:00'], [tx('Todo el día'), '08:00', '21:00']].map(([l, a, z]) => (
              <button type="button" key={l} className="chip text-sm" aria-pressed={d.windowStart === a && d.windowEnd === z} onClick={() => set({ windowStart: a, windowEnd: z })}>{l}</button>
            ))}
          </div>
        </section>
      )}

      {isTask && d.title.trim() && d.durationMin > 0 && (
        <TaskSuggestion data={data} draft={d} editId={req.editId} pin={pin} setPin={setPin} />
      )}

      {(features.checklist || d.checklist.length > 0) && <ChecklistEditor items={d.checklist} mode={d.checklistMode} repeating={isTask ? d.repeatWeekdays.length > 0 : d.repeat !== 'once'}
        onChange={(checklist, checklistMode) => set({ checklist, checklistMode })} />}

      {/* 4. Más opciones */}
      <details className="panel px-3 py-2 mb-3">
        <summary className="cursor-pointer font-semibold py-1.5 text-sm">{t('Más opciones')}</summary>
        <div className="pt-2">
          {!isTask && member && !needsCompany && <WithPicker d={d} set={set} owner={member} sorted={sorted} carers={otherCarers} />}
          {!isTask && (
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('Ida, otro tiempo (min)')}><NumberInput className="field" value={d.travelBefore} onValue={(travelBefore) => set({ travelBefore })} /></Field>
              <Field label={t('Vuelta, otro tiempo (min)')}><NumberInput className="field" value={d.travelAfter} onValue={(travelAfter) => set({ travelAfter })} /></Field>
            </div>
          )}
          {isTask && (
            <>
              <Toggle checked={d.splittable} onChange={(splittable) => set({ splittable })} label={t('Se puede partir en trozos')} hint={t('Bloques de 25 a 90 min: más fácil empezar.')} />
              <Field label={t('Primer paso')} hint={t('La acción más pequeña para arrancar. Ayuda mucho con el TDAH.')}>
                <input className="field" value={d.firstStep} onChange={(e) => set({ firstStep: e.target.value })} placeholder={t('Sacar la tabla y el cuchillo')} />
              </Field>
            </>
          )}
          {data.lists.length > 0 && (
            <Field label={t('Lista vinculada')} hint={t('Quien se encargue la verá aquí y podrá ir tachando.')}>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="chip" aria-pressed={!d.listId} onClick={() => set({ listId: undefined })}>{t('Ninguna')}</button>
                {data.lists.map((l) => (
                  <button type="button" key={l.id} className="chip" aria-pressed={d.listId === l.id} onClick={() => set({ listId: l.id })}>{l.icon} {l.name}</button>
                ))}
              </div>
            </Field>
          )}
          {!req.template && (
            <Toggle checked={d.saveAsTemplate} onChange={(saveAsTemplate) => set({ saveAsTemplate })} label={t('Guardar en la biblioteca')} hint={t('Para apuntarlo otra vez con un toque.')} />
          )}
        </div>
      </details>

      {/* 5. Guardar (siempre visible) */}
      <div className="sticky bottom-0 -mx-4 px-4 pt-2 pb-1" style={{ background: 'var(--bg)' }}>
        {error && <p className="conflict font-semibold text-sm mb-2">{error}</p>}
        <div className="flex gap-2">
          {req.editId && <ConfirmButton onConfirm={del} confirmLabel={t('¿Borrar?')}><Icon name="trash" size={18} /></ConfirmButton>}
          <button className="btn btn-primary flex-1" onClick={save}>{confirmDup ? tx('Guardar igualmente') : S.save}</button>
        </div>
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
      label={adult ? tx('¿Va con alguien?') : tx('¿Quién va con {name}?', { name: owner.name })}
      hint={adult ? tx('Puede ser una persona o una mascota. Aparecerá en la agenda de los dos.') : tx('Si eliges a alguien, aparecerá en su agenda.')}
    >
      <div className="flex flex-wrap gap-2">
        {adult ? (
          <button type="button" className="chip" aria-pressed={!d.withId} onClick={() => set({ withId: undefined })}>{t('Solo/a')}</button>
        ) : (
          <button type="button" className="chip" aria-pressed={d.withId === 'auto'} onClick={() => set({ withId: 'auto' })}>{t('Quien esté libre')}</button>
        )}
        {options.map((m) => (
          <button type="button" key={m.id} className="chip !pl-1" aria-pressed={d.withId === m.id} onClick={() => set({ withId: m.id })}>
            <Avatar member={m} size={26} /> {m.name}
          </button>
        ))}
      </div>
      {showFallback && (
        <div className="mt-2">
          <Toggle checked={d.fallback} onChange={(fallback) => set({ fallback })} label={tx('Si {v0} no puede, que vaya otra persona', { v0: chosen!.name })} hint={d.fallback ? tx('La app busca a otra persona libre.') : tx('Tiene que ser {v0}: si está ocupado/a, saldrá un aviso en rojo.', { v0: chosen!.name })} />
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
  const now = nowIn(data.household.timezone);
  const today = now.date;
  const nowMin = Math.ceil(now.min / 15) * 15;
  const [editing, setEditing] = useState(false);
  const [pDate, setPDate] = useState('');
  const [pTime, setPTime] = useState('');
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
    const plan = buildWeek({ ...data, tasks: [...data.tasks.filter((x) => x.id !== id), t], weekStart, today, nowMin });
    const mine = plan.days.flatMap((x) => x.blocks).filter((b) => b.sourceId === id);
    // En las que se repiten, enseñar la próxima vez, no un día que ya pasó.
    const block = mine.find((b) => b.date > today || (b.date === today && b.end > now.min)) ?? mine[0];
    const pending = plan.pendingTasks.some((x) => x.id === id);
    return { block, pending };
  }, [data, d, editId, today, nowMin, now.min]);

  if (sug.pending) return <p className="text-sm muted my-3">{t('Quedará en «Sin asignar» hasta que alguien la reparta.')}</p>;
  const sb = sug.block;
  const doer = sb ? sb.caregiverId ?? sb.memberId : d.caregiverId ?? d.memberId ?? '';
  const who = data.members.find((m) => m.id === doer)?.name;
  const canPick = !d.repeatWeekdays.length && !d.splittable;
  const startEdit = () => { setPDate(pin?.date ?? sb?.date ?? (d.hasDate ? d.date : today)); setPTime(pin?.start ?? (sb ? fmt(sb.start) : '')); setEditing(true); };
  const past = !!pTime && isValidTime(pTime) && pDate === today && toMin(pTime) < now.min;
  const late = !!pTime && isValidTime(pTime) && toMin(pTime) + d.durationMin > toMin(d.windowEnd);
  const picker = editing && (
    <div className="mt-2 flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <input type="date" className="field" value={pDate} min={today} onChange={(e) => setPDate(e.target.value)} aria-label={t('Día')} />
        <input type="time" className="field mono" value={pTime} onChange={(e) => setPTime(e.target.value)} aria-label={t('Hora')} />
      </div>
      {past && <p className="text-xs warn font-semibold">{t('Esa hora de hoy ya ha pasado.')}</p>}
      {late && <p className="text-xs warn font-semibold">{t('Terminaría después de las ')}{d.windowEnd} (hora límite).</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary flex-1" disabled={!pDate || !isValidTime(pTime) || past || !doer}
          onClick={() => { setPin({ date: pDate, start: pTime, end: fmt(toMin(pTime) + d.durationMin), doer }); setEditing(false); }}>{t('Usar esta hora')}</button>
        <button className="btn btn-ghost" onClick={() => setEditing(false)}>{t('Cancelar')}</button>
      </div>
      {!doer && <p className="text-xs muted">{t('Elige primero quién la hace.')}</p>}
    </div>
  );
  if (!sb && !pin) return (
    <div className="my-3">
      <p className="text-sm warn font-semibold">{t('Con estas condiciones no cabe esta semana. Prueba otro día, otra franja o menos duración.')}</p>
      {canPick && !editing && <button className="text-sm underline mt-1" onClick={startEdit}>{t('Elegir yo la hora')}</button>}
      {picker}
    </div>
  );
  const custom = !!pin && (!sb || pin.date !== sb.date || pin.start !== fmt(sb.start));
  const b = custom ? { date: pin!.date, start: toMin(pin!.start), end: toMin(pin!.end) } : sb!;
  const accepted = !!pin && pin.date === b.date && pin.start === fmt(b.start);
  return (
    <div className="rounded-2xl p-3 my-3" style={{ background: 'var(--brand-soft)' }}>
      <div className="eyebrow" style={{ color: 'var(--brand)' }}>{accepted ? tx('Hora aceptada') : tx('Sugerencia de la app')}</div>
      <div className="font-semibold mt-0.5 first-letter:uppercase">{dayLabel(b.date)} · <span className="mono">{fmt(b.start)}–{fmt(b.end)}</span>{who ? ` · ${who}` : ''}</div>
      {canPick && !editing && (
        accepted ? (
          <span className="flex gap-4 mt-1">
            <button className="text-sm underline" onClick={startEdit}>{t('Cambiar hora')}</button>
            <button className="text-sm underline" onClick={() => setPin(null)}>{custom ? tx('Volver a la sugerencia') : tx('Dejarla como sugerencia')}</button>
          </span>
        ) : (
          <div className="flex gap-2 mt-2">
            <button className="btn btn-primary flex-1" onClick={() => setPin({ date: b.date, start: fmt(b.start), end: fmt(b.end), doer })}><Icon name="check" size={18} /> {t('Aceptar esta hora')}</button>
            <button className="btn btn-ghost" onClick={startEdit}>{t('Otra hora')}</button>
          </div>
        )
      )}
      {picker}
      {!accepted && <p className="text-xs muted mt-1.5">{t('Si no la aceptas, saldrá como sugerencia en la agenda y podrás aceptarla luego.')}</p>}
    </div>
  );
}

/** ¿Ya hay algo igual? Mismo título y persona, y que coincida en fecha o en días. */
function findDuplicate(data: HouseData, d: Draft): string | undefined {
  const t = d.title.trim().toLowerCase();
  const same = (x: { title: string; memberId?: string }) => x.title.trim().toLowerCase() === t && (x.memberId ?? '') === (d.memberId ?? '');
  if (d.kind === 'task') {
    const hit = data.tasks.find((x) => same(x) && !x.done && (d.hasDate ? x.date === d.date : !x.date));
    return hit ? `${hit.title}${hit.date ? ` (${dayLabel(hit.date)})` : ''}` : undefined;
  }
  const days = d.repeat === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : d.repeat === 'weekly' ? d.weekdays : [weekday(d.date)];
  const c = data.commitments.find((x) => same(x) && (x.repeatWeekly
    ? (x.weekdays?.length ? x.weekdays : [weekday(x.date)]).some((w) => days.includes(w))
    : d.repeat === 'once' ? x.date === d.date : days.includes(weekday(x.date))));
  if (c) return `${c.title}${c.repeatWeekly ? '' : ` (${dayLabel(c.date)})`}`;
  const r = data.routines.find((x) => same(x) && (x.weekdays.length === 0 || x.weekdays.some((w) => days.includes(w))));
  return r ? r.title : undefined;
}

/** Checklist del plan: pasos fijos que se reinician o pendientes que pasan a la siguiente vez. */
function ChecklistEditor({ items, mode, repeating, onChange }: {
  items: CheckItem[]; mode: ChecklistMode; repeating: boolean; onChange: (items: CheckItem[], mode: ChecklistMode) => void;
}) {
  const [open, setOpen] = useState(items.length > 0);
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t) return;
    onChange([...items, { id: uid('chk'), text: t, done: false }], mode);
    setText('');
  };
  if (!open) return <button type="button" className="text-sm underline self-start mb-3" onClick={() => setOpen(true)}>{t('✅ Añadir checklist')}</button>;
  return (
    <section className="panel p-3 mb-3">
      <div className="text-xs font-semibold mb-1.5">{t('✅ Checklist')}</div>
      {repeating && (
        <>
          <Segmented value={mode} onChange={(m) => onChange(items, m)} options={[{ value: 'reset', label: tx('Se reinicia cada vez') }, { value: 'carry', label: tx('Pendientes que pasan') }]} />
          <p className="text-xs muted -mt-1 mb-2">{mode === 'reset' ? tx('Pasos fijos: cada vez empiezan sin marcar.') : tx('Lo que no taches pasa a la siguiente vez de este plan (lo del lunes sale el martes).')}</p>
        </>
      )}
      {items.length > 0 && (
        <ul className="flex flex-col gap-1 mb-2">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-2">
              <span className="muted">•</span>
              <input className="field !min-h-9 !py-1" value={it.text} aria-label={t('Punto de la lista')}
                onChange={(e) => onChange(items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)), mode)} />
              <button type="button" className="muted px-2" aria-label={`Quitar ${it.text}`} onClick={() => onChange(items.filter((x) => x.id !== it.id), mode)}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input id="check-new" className="field" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder={mode === 'carry' && repeating ? tx('Contestar correos, enviar informe…') : tx('Llevar la cartilla…')} />
        <button type="button" className="btn btn-ghost" onClick={add} disabled={!text.trim()} aria-label={t('Añadir punto')}>+</button>
      </div>
    </section>
  );
}
