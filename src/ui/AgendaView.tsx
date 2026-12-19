import { useState } from 'react';
import type { HouseData, WeekPlan } from '../core/model';
import { S, dayLabel, shortDate, t as tx } from '../i18n';
import { addDays, weekday } from '../core/time';
import { badgesFor } from './blockInfo';
import { AssignSheet } from './WeekTools';
import { Avatar, Segmented } from './controls';
import { BlockRow } from './BlockRow';
import { WeekView, MonthView } from './CalendarViews';
import { Columns } from './Columns';
import { useMembers, useUi, useWide } from './ctx';
import { GoalsCard } from './Goals';
import { endTaskDrag, startTaskDrag, type ExternalTask, type GridColumn } from './TimeGrid';
import { isUnassigned, type Task } from '../core/model';
import { fmt } from '../core/time';
import { showToast, upsert } from '../store';
import { toggleTaskDone } from './doneToggle';
import { acceptBlock } from './accept';
import { logOf } from './logs';
import { Icon } from './icons';

interface Props {
  data: HouseData;
  plan: WeekPlan;
  weekStart: string;
  setWeekStart: (d: string) => void;
  date: string;
  setDate: (d: string) => void;
  today: string;
  nowMin: number;
  /** Miembros elegidos. Vacío = toda la familia. */
  filter: string[];
  setFilter: (ids: string[]) => void;
  meId: string | null;
}

export function AgendaView({ data, plan, weekStart, setWeekStart, date, setDate, today, nowMin, filter, setFilter, meId }: Props) {
  const ui = useUi();
  // Doble toque en un hueco: «Añadirlo yo» con el día, la hora y la persona ya puestos.
  const create = (date: string, start: number, memberId?: string) => {
    navigator.vibrate?.(10);
    ui.openEntry({ kind: 'commitment', date, memberId, start: fmt(start) });
  };
  const { sorted, byId, people } = useMembers(data);
  const wide = useWide();
  const [mode, setMode] = useState<'day' | 'week' | 'month'>(() => (window.matchMedia?.('(min-width: 1024px)').matches ? 'week' : 'day'));
  const [hidePets, setHidePetsState] = useState(() => { try { return localStorage.getItem('houserhythm:hidePets') === '1'; } catch { return false; } });
  const setHidePets = (v: boolean) => { setHidePetsState(v); try { localStorage.setItem('houserhythm:hidePets', v ? '1' : '0'); } catch { /* sin almacenamiento */ } };
  const [assignAt, setAssignAt] = useState<{ date: string; start: number } | undefined>();
  const [dayView, setDayView] = useState<'grid' | 'list'>(() => {
    try { return (localStorage.getItem('houserhythm:dayview') as 'grid' | 'list') ?? 'grid'; } catch { return 'grid'; }
  });
  const changeDayView = (v: 'grid' | 'list') => {
    setDayView(v);
    try { localStorage.setItem('houserhythm:dayview', v); } catch { /* sin almacenamiento */ }
  };
  const [month, setMonth] = useState(date.slice(0, 7));
  const pickDay = (d: string) => { setDate(d); setWeekStart(startOf(d)); setMode('day'); };
  const [assign, setAssign] = useState<string | null>(null);
  const day = plan.days.find((d) => d.date === date) ?? plan.days[0];
  const all = filter.length === 0;
  const sel = new Set(filter);
  const visible = all ? day.blocks : day.blocks.filter((b) => sel.has(b.memberId) || (!!b.caregiverId && sel.has(b.caregiverId)));
  const ribbonMembers = all ? sorted : sorted.filter((m) => sel.has(m.id));
  const single = filter.length === 1 ? filter[0] : undefined;
  const pets = sorted.filter((m) => m.kind === 'pet');
  const same = (ids: string[]) => ids.length === filter.length && ids.every((i) => sel.has(i));
  const toggle = (id: string) => setFilter(sel.has(id) ? filter.filter((x) => x !== id) : [...filter, id]);
  const isThisWeek = weekStart === startOf(today);

  const moveWeek = (n: number) => {
    const ws = addDays(weekStart, 7 * n);
    setWeekStart(ws);
    setDate(addDays(ws, (weekday(date) - 1 + 7) % 7));
  };

  const placeTask = (t: ExternalTask, col: GridColumn, start: number) => {
    const task = data.tasks.find((x) => x.id === t.id);
    if (!task) return;
    const dur = t.durationMin;
    const pin = { date: col.date, weekOf: undefined, windowStart: fmt(start), windowEnd: fmt(Math.min(start + dur, 24 * 60 - 1)), accepted: true, splittable: false };
    const colMember = byId.get(col.key);
    const who = colMember ?? (single ? byId.get(single) : undefined);
    const when = tx('{v0} a las {v1}', { v0: dayLabel(col.date), v1: fmt(start) });
    if (!isUnassigned(task)) {
      upsert<Task>('tasks', { ...task, ...pin });
      showToast(`«${task.title}»: ${when}`, () => upsert<Task>('tasks', task));
      return;
    }
    if (who && who.kind === 'person' && who.canCare) {
      upsert<Task>('tasks', { ...task, ...pin, assigneeId: who.id, autoAssign: false });
      showToast(`«${task.title}» para ${who.name}, ${when}`, () => upsert<Task>('tasks', task));
      return;
    }
    setAssignAt({ date: col.date, start });
    setAssign(task.id);
  };

  const side = (
    <>
      {plan.pendingTasks.length > 0 && (
        <section className="panel p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-lg font-bold">{tx('Sin asignar')}</h3>
            <span className="text-sm muted">{plan.pendingTasks.length} {plan.pendingTasks.length === 1 ? 'tarea' : 'tareas'}</span>
          </div>
          <p className="text-sm muted mb-3">{wide ? tx('Arrástralas al calendario para darles día, hora y persona. O pide al organizador que las reparta.') : tx('Tareas de la casa que todavía no son de nadie. Asígnalas tú o pide al organizador que las reparta en los huecos libres.')}</p>
          <ul className="flex flex-col gap-2 mb-3">
            {plan.pendingTasks.map((t) => (
              <li key={t.id} className={`flex items-center justify-between gap-2 ${wide ? 'card px-2.5 py-2 cursor-grab active:cursor-grabbing' : ''}`}
                draggable={wide} onDragStart={(e) => startTaskDrag(e, { id: t.id, title: t.title, icon: t.icon, durationMin: t.durationMin })} onDragEnd={endTaskDrag}>
                <span className="min-w-0">
                  {wide && <span className="muted mr-1" aria-hidden>⠿</span>}{t.icon} <b>{t.title}</b>
                  <span className="text-xs muted"> · {t.durationMin}{tx(' min')}{t.date ? ` · ${shortDate(t.date)}` : ''}</span>
                </span>
                <button className="btn btn-ghost !min-h-9 text-sm" onClick={() => setAssign(t.id)}>{tx('Asignar')}</button>
              </li>
            ))}
          </ul>
          <button className="btn btn-primary w-full" onClick={() => ui.openOrganizer(tx('Toca asignar las tareas pendientes'))}><Icon name="chat" size={18} /> {tx('Que el organizador las reparta')}</button>
        </section>
      )}
      <AssignSheet taskId={assign} onClose={() => { setAssign(null); setAssignAt(undefined); }} data={data} date={assignAt?.date ?? date} at={assignAt} />

      {plan.unplacedTasks.length > 0 && (
        <section className="panel p-4" style={{ borderStyle: 'dashed' }}>
          <h3 className="text-lg font-bold">{S.toReplan}</h3>
          <p className="text-sm muted mb-3">{S.toReplanHelp}</p>
          <ul className="flex flex-col gap-2">
            {plan.unplacedTasks.map((u, i) => (
              <li key={`${u.task.id}-${i}`} className={`flex items-center justify-between gap-2 ${wide ? 'cursor-grab' : ''}`}
                draggable={wide} onDragStart={(e) => startTaskDrag(e, { id: u.task.id, title: u.task.title, icon: u.task.icon, durationMin: Math.min(u.remainingMin, u.task.durationMin) })} onDragEnd={endTaskDrag}>
                <span className="min-w-0">
                  {u.task.icon} <b>{u.task.title}</b>
                  <span className="text-xs muted"> {tx('· faltan ')}{u.remainingMin}{tx(' min')}{u.date ? ` · ${shortDate(u.date)}` : ''}</span>
                </span>
                <button className="btn btn-soft !min-h-9 text-sm" onClick={() => ui.openEntry({ editId: u.task.id, kind: 'task' })}>{tx('Recolocar')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {wide && <GoalsCard data={data} weekStart={weekStart} today={today} meId={meId} compact />}
      <section className="rounded-[1.4rem] p-4 flex flex-col gap-2" style={{ background: 'var(--brand-soft)' }} data-tour="weektools">
        <button className="flex items-center gap-3 text-left" onClick={() => ui.openOrganizer(undefined, weekStart)}>
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}><Icon name="chat" size={22} /></span>
          <span className="min-w-0">
            <span className="block font-bold text-[17px]">{tx('Organizador')}</span>
            <span className="block text-sm">{tx('Pídeselo como lo dirías. Te propone y tú confirmas.')}</span>
          </span>
        </button>
        {[
          ['📅', tx('Organiza esta semana'), tx('Organiza la semana del {v0}: revisa conflictos, reparte lo que falta y deja huecos para descansar.', { v0: shortDate(weekStart) })],
          ['🔁', tx('Copia lo de la semana pasada'), tx('Copia a esta semana las citas y tareas sueltas de la semana pasada (lo que no se repite solo). Pregúntame si alguna no hace falta.')],
          ['🤲', tx('Reparte las tareas sin asignar'), tx('Toca asignar las tareas pendientes')],
        ].map(([e, l, msg]) => (
          <button key={l} className="card px-3 py-2.5 text-left text-sm font-semibold flex items-center gap-2" onClick={() => ui.openOrganizer(msg, weekStart, l)}>
            <span>{e}</span> {l}
          </button>
        ))}
        <button className="card px-3 py-2.5 text-left text-sm font-semibold flex items-center gap-2" onClick={() => ui.openAbsence(single)}>
          <span>✈️</span> {tx('Ausencias: marcar o quitar')}
        </button>
      </section>
    </>
  );

  return (
    <div className={wide ? 'grid grid-cols-[minmax(0,1fr)_320px] gap-6 items-start' : ''}>
    <div className="flex flex-col gap-4 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="eyebrow">{isThisWeek ? S.thisWeek : tx('Semana')}</div>
          <h2 className="text-2xl font-bold leading-tight">{shortDate(weekStart)} – {shortDate(addDays(weekStart, 6))}</h2>
        </div>
        <div className="flex gap-1.5">
          <button className="w-10 h-10 rounded-full flex items-center justify-center panel" onClick={() => moveWeek(-1)} aria-label={tx('Semana anterior')}><Icon name="left" size={18} /></button>
          {!isThisWeek && <button className="h-10 px-3 rounded-full panel text-sm font-semibold" onClick={() => { setWeekStart(startOf(today)); setDate(today); }}>{tx('Hoy')}</button>}
          <button className="w-10 h-10 rounded-full flex items-center justify-center panel" onClick={() => moveWeek(1)} aria-label={tx('Semana siguiente')}><Icon name="right" size={18} /></button>
        </div>
      </div>

      <Segmented value={mode} onChange={(m) => { setMode(m); if (m === 'month') setMonth(date.slice(0, 7)); }} options={[{ value: 'day', label: tx('Día') }, { value: 'week', label: tx('Semana') }, { value: 'month', label: tx('Mes') }]} />

      {mode === 'day' && <div className="grid grid-cols-7 gap-1" role="tablist" data-tour="days">
        {plan.days.map((d) => {
          const isSel = d.date === date;
          const isToday = d.date === today;
          return (
            <button
              key={d.date}
              role="tab"
              aria-selected={isSel}
              onClick={() => setDate(d.date)}
              className="relative rounded-2xl py-2 flex flex-col items-center gap-0.5"
              style={{ background: isSel ? 'var(--ink)' : 'transparent', color: isSel ? 'var(--bg)' : undefined }}
            >
              <span className="text-[11px] font-bold tracking-wide" style={{ opacity: isSel ? 0.75 : 0.6 }}>{S.weekdaysShort[weekday(d.date)]}</span>
              <span className="display text-lg font-bold leading-none">{Number(d.date.slice(8))}</span>
              <span className="h-1.5 flex items-center gap-0.5">
                {isToday && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--sun)' }} />}
                {d.hasConflict && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--conflict)' }} aria-label={tx('hay avisos')} />}
              </span>
            </button>
          );
        })}
      </div>}

      <div className="flex flex-col gap-2" data-tour="filters">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4">
          {meId && <button className="chip" aria-pressed={same([meId])} onClick={() => setFilter([meId])}>{tx('Solo yo')}</button>}
          <button className="chip" aria-pressed={all} onClick={() => setFilter([])}>{S.all}</button>
          {people.length > 1 && <button className="chip" aria-pressed={!all && same(people.map((p) => p.id))} onClick={() => setFilter(people.map((p) => p.id))}>{tx('Personas')}</button>}
          {pets.length > 0 && <button className="chip" aria-pressed={!all && same(pets.map((p) => p.id))} onClick={() => setFilter(pets.map((p) => p.id))}>{tx('Mascotas')}</button>}
        </div>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4">
          {sorted.map((m) => {
            const on = !all && sel.has(m.id);
            return (
              <button key={m.id} className="chip !pl-1 !pr-3" onClick={() => toggle(m.id)} aria-pressed={on}
                style={on ? { background: m.color, borderColor: m.color, color: '#fff' } : undefined}>
                <Avatar member={m} size={26} /> {m.name}
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'day' && (
        <div className="flex items-end justify-between gap-2 mt-1">
          <h3 className="text-xl font-bold first-letter:uppercase">{dayLabel(day.date)}</h3>
          <div className="w-36 shrink-0"><Segmented value={dayView} onChange={changeDayView} options={[{ value: 'grid', label: tx('Horas') }, { value: 'list', label: tx('Lista') }]} /></div>
        </div>
      )}

      {mode === 'week' ? (
        <>
          {data.members.some((m) => m.kind === 'pet') && (
            <button className="chip text-sm !min-h-8 self-start" aria-pressed={hidePets} onClick={() => setHidePets(!hidePets)}>
              🐾 {hidePets ? tx('Rutinas de mascotas ocultas') : tx('Ocultar rutinas de mascotas')}
            </button>
          )}
          <WeekView plan={plan} data={data} filter={filter} byId={byId} today={today} nowMin={nowMin} onOpen={ui.openBlock} onDrop={ui.requestMove} onResize={(b, s, e) => ui.requestMove(b, b.date, s, e)} onPickDay={pickDay} onExternalDrop={wide ? placeTask : undefined} tall={wide} hidePets={hidePets} onCreate={create} />
        </>
      ) : mode === 'month' ? (
        <MonthView data={data} filter={filter} byId={byId} today={today} month={month} setMonth={setMonth} onPickDay={pickDay} />
      ) : dayView === 'grid' ? (
        <Columns day={day} members={ribbonMembers} byId={byId} data={data} nowMin={day.date === today ? nowMin : undefined} onOpen={ui.openBlock} onDrop={ui.requestMove} onResize={(b, s, e) => ui.requestMove(b, b.date, s, e)} onExternalDrop={wide ? placeTask : undefined} tall={wide} onCreate={create} />
      ) : visible.length === 0 ? (
        <div className="panel p-6 text-center">
          <p className="display text-lg font-semibold mb-1">{tx('Día despejado')}</p>
          <p className="muted text-sm mb-4">{tx('No hay nada apuntado')}{single ? ` para ${byId.get(single)?.name}` : ''}.</p>
          <button className="btn btn-primary" onClick={() => ui.openAdd({ date: day.date, memberId: single })}><Icon name="plus" size={18} /> {tx('Añadir')}</button>
        </div>
      ) : (
        <ul className="flex flex-col">
          {visible.map((b) => (
            <BlockRow
              key={b.id}
              block={b}
              byId={byId}
              viewerId={single ?? (filter.length === 0 ? undefined : meId ?? undefined)}
              past={b.date < today || (b.date === today && b.end <= nowMin)}
              live={b.date === today && b.start <= nowMin && nowMin < b.end}
              badges={badgesFor(data, b)}
              log={logOf(data, b)}
              onOpen={() => ui.openBlock(b)}
              onToggleDone={b.sourceType === 'task' ? () => toggleTaskDone(data, b) : undefined}
              onAccept={b.suggested ? () => acceptBlock(data, b) : undefined}
            />
          ))}
        </ul>
      )}

      {!wide && side}
    </div>
    {wide && <aside className="sticky top-16 flex flex-col gap-4 max-h-[calc(100dvh-5rem)] overflow-y-auto pb-4 no-scrollbar">{side}</aside>}
    </div>
  );
}

export function startOf(date: string) {
  return addDays(date, -((weekday(date) + 6) % 7));
}
