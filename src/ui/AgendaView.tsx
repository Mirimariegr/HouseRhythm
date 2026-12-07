import { useState } from 'react';
import type { HouseData, WeekPlan } from '../core/model';
import { S, dayLabel, shortDate } from '../i18n';
import { addDays, weekday } from '../core/time';
import { badgesFor } from './blockInfo';
import { AssignSheet, CopyWeekSheet, WorkPlannerSheet } from './WeekTools';
import { Avatar, Segmented } from './controls';
import { BlockRow } from './BlockRow';
import { WeekView, MonthView } from './CalendarViews';
import { Columns } from './Columns';
import { useMembers, useUi } from './ctx';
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
  const { sorted, byId, people } = useMembers(data);
  const [mode, setMode] = useState<'day' | 'week' | 'month'>('day');
  const [dayView, setDayView] = useState<'grid' | 'list'>(() => {
    try { return (localStorage.getItem('houserhythm:dayview') as 'grid' | 'list') ?? 'grid'; } catch { return 'grid'; }
  });
  const changeDayView = (v: 'grid' | 'list') => {
    setDayView(v);
    try { localStorage.setItem('houserhythm:dayview', v); } catch { /* sin almacenamiento */ }
  };
  const [month, setMonth] = useState(date.slice(0, 7));
  const pickDay = (d: string) => { setDate(d); setWeekStart(startOf(d)); setMode('day'); };
  const [tool, setTool] = useState<'copy' | 'work' | null>(null);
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="eyebrow">{isThisWeek ? S.thisWeek : 'Semana'}</div>
          <h2 className="text-2xl font-bold leading-tight">{shortDate(weekStart)} – {shortDate(addDays(weekStart, 6))}</h2>
        </div>
        <div className="flex gap-1.5">
          <button className="w-10 h-10 rounded-full flex items-center justify-center panel" onClick={() => moveWeek(-1)} aria-label="Semana anterior"><Icon name="left" size={18} /></button>
          {!isThisWeek && <button className="h-10 px-3 rounded-full panel text-sm font-semibold" onClick={() => { setWeekStart(startOf(today)); setDate(today); }}>Hoy</button>}
          <button className="w-10 h-10 rounded-full flex items-center justify-center panel" onClick={() => moveWeek(1)} aria-label="Semana siguiente"><Icon name="right" size={18} /></button>
        </div>
      </div>

      <Segmented value={mode} onChange={(m) => { setMode(m); if (m === 'month') setMonth(date.slice(0, 7)); }} options={[{ value: 'day', label: 'Día' }, { value: 'week', label: 'Semana' }, { value: 'month', label: 'Mes' }]} />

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
                {d.hasConflict && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--conflict)' }} aria-label="hay avisos" />}
              </span>
            </button>
          );
        })}
      </div>}

      <div className="flex flex-col gap-2" data-tour="filters">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4">
          {meId && <button className="chip" aria-pressed={same([meId])} onClick={() => setFilter([meId])}>Solo yo</button>}
          <button className="chip" aria-pressed={all} onClick={() => setFilter([])}>{S.all}</button>
          {people.length > 1 && <button className="chip" aria-pressed={!all && same(people.map((p) => p.id))} onClick={() => setFilter(people.map((p) => p.id))}>Personas</button>}
          {pets.length > 0 && <button className="chip" aria-pressed={!all && same(pets.map((p) => p.id))} onClick={() => setFilter(pets.map((p) => p.id))}>Mascotas</button>}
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
          <div className="w-36 shrink-0"><Segmented value={dayView} onChange={changeDayView} options={[{ value: 'grid', label: 'Horas' }, { value: 'list', label: 'Lista' }]} /></div>
        </div>
      )}

      {mode === 'week' ? (
        <WeekView plan={plan} data={data} filter={filter} byId={byId} today={today} nowMin={nowMin} onOpen={ui.openBlock} onDrop={ui.requestMove} onPickDay={pickDay} />
      ) : mode === 'month' ? (
        <MonthView data={data} filter={filter} byId={byId} today={today} month={month} setMonth={setMonth} onPickDay={pickDay} />
      ) : dayView === 'grid' ? (
        <Columns day={day} members={ribbonMembers} byId={byId} data={data} nowMin={day.date === today ? nowMin : undefined} onOpen={ui.openBlock} onDrop={ui.requestMove} />
      ) : visible.length === 0 ? (
        <div className="panel p-6 text-center">
          <p className="display text-lg font-semibold mb-1">Día despejado</p>
          <p className="muted text-sm mb-4">No hay nada apuntado{single ? ` para ${byId.get(single)?.name}` : ''}.</p>
          <div className="flex flex-col gap-2 max-w-xs mx-auto">
            <button className="btn btn-primary" onClick={() => ui.openOrganizer()}><Icon name="chat" size={18} /> Pedírselo al organizador</button>
            <button className="btn btn-ghost" onClick={() => ui.openEntry({ date: day.date, memberId: single })}><Icon name="edit" size={18} /> Añadirlo yo</button>
          </div>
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

      {plan.pendingTasks.length > 0 && (
        <section className="panel p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-lg font-bold">Sin asignar</h3>
            <span className="text-sm muted">{plan.pendingTasks.length} {plan.pendingTasks.length === 1 ? 'tarea' : 'tareas'}</span>
          </div>
          <p className="text-sm muted mb-3">Tareas de la casa que todavía no son de nadie. Asígnalas tú o pide al organizador que las reparta en los huecos libres.</p>
          <ul className="flex flex-col gap-2 mb-3">
            {plan.pendingTasks.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  {t.icon} <b>{t.title}</b>
                  <span className="text-xs muted"> · {t.durationMin} min{t.date ? ` · ${shortDate(t.date)}` : ''}</span>
                </span>
                <button className="btn btn-ghost !min-h-9 text-sm" onClick={() => setAssign(t.id)}>Asignar</button>
              </li>
            ))}
          </ul>
          <button className="btn btn-primary w-full" onClick={() => ui.openOrganizer('Toca asignar las tareas pendientes')}><Icon name="chat" size={18} /> Que el organizador las reparta</button>
        </section>
      )}
      <AssignSheet taskId={assign} onClose={() => setAssign(null)} data={data} date={date} />

      {plan.unplacedTasks.length > 0 && (
        <section className="panel p-4" style={{ borderStyle: 'dashed' }}>
          <h3 className="text-lg font-bold">{S.toReplan}</h3>
          <p className="text-sm muted mb-3">{S.toReplanHelp}</p>
          <ul className="flex flex-col gap-2">
            {plan.unplacedTasks.map((u, i) => (
              <li key={`${u.task.id}-${i}`} className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  {u.task.icon} <b>{u.task.title}</b>
                  <span className="text-xs muted"> · faltan {u.remainingMin} min{u.date ? ` · ${shortDate(u.date)}` : ''}</span>
                </span>
                <button className="btn btn-soft !min-h-9 text-sm" onClick={() => ui.openEntry({ editId: u.task.id, kind: 'task' })}>Recolocar</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid grid-cols-2 gap-2 mt-1" data-tour="weektools">
        <button className="panel p-3 text-left flex flex-col gap-1" onClick={() => setTool('copy')}>
          <Icon name="copy" size={20} className="text-[var(--brand)]" />
          <span className="font-semibold text-sm leading-tight">Copiar la semana anterior</span>
          <span className="text-xs muted leading-snug">Trabajo, citas y tareas, revisando antes</span>
        </button>
        <button className="panel p-3 text-left flex flex-col gap-1" onClick={() => setTool('work')}>
          <Icon name="work" size={20} className="text-[var(--brand)]" />
          <span className="font-semibold text-sm leading-tight">Trabajo de la semana</span>
          <span className="text-xs muted leading-snug">Un toque por día para cada persona</span>
        </button>
      </section>
      <CopyWeekSheet open={tool === 'copy'} onClose={() => setTool(null)} data={data} weekStart={weekStart} />
      <WorkPlannerSheet open={tool === 'work'} onClose={() => setTool(null)} data={data} weekStart={weekStart} meId={meId} />
    </div>
  );
}

export function startOf(date: string) {
  return addDays(date, -((weekday(date) + 6) % 7));
}
