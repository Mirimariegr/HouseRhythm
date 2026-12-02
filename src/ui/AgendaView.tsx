import { useState } from 'react';
import { badgesFor } from './blockInfo';
import { CopyWeekSheet, WorkPlannerSheet } from './WeekTools';
import type { HouseData, WeekPlan } from '../core/model';
import { S, dayLabel, shortDate } from '../i18n';
import { addDays, weekday } from '../core/time';
import { Avatar, Segmented } from './controls';
import { BlockRow } from './BlockRow';
import { Ribbon } from './Ribbon';
import { useMembers, useUi } from './ctx';
import { toggleTaskDone } from './doneToggle';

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
  const [mode, setMode] = useState<'list' | 'ribbon'>('list');
  const [tool, setTool] = useState<'copy' | 'work' | null>(null);
  const day = plan.days.find((d) => d.date === date) ?? plan.days[0];
  const all = filter.length === 0;
  const sel = new Set(filter);
  const visible = all ? day.blocks : day.blocks.filter((b) => sel.has(b.memberId) || (!!b.caregiverId && sel.has(b.caregiverId)));
  const ribbonMembers = all ? sorted : sorted.filter((m) => sel.has(m.id));
  const single = filter.length === 1 ? filter[0] : undefined;
  const pets = sorted.filter((m) => m.kind === 'pet');
  const same = (ids: string[]) => ids.length === filter.length && ids.every((i) => sel.has(i));
  const toggle = (id: string) => setFilter(sel.has(id) ? filter.filter((x) => x !== id) : [...filter, id]);

  const moveWeek = (n: number) => {
    const ws = addDays(weekStart, 7 * n);
    setWeekStart(ws);
    setDate(addDays(ws, (weekday(date) - 1 + 7) % 7));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button className="btn btn-ghost !px-3" onClick={() => moveWeek(-1)} aria-label="Semana anterior">‹</button>
        <button className="text-center min-w-0" onClick={() => { setWeekStart(startOf(today)); setDate(today); }}>
          <div className="font-bold">{shortDate(weekStart)} – {shortDate(addDays(weekStart, 6))}</div>
          <div className="text-xs muted underline">{S.thisWeek}</div>
        </button>
        <button className="btn btn-ghost !px-3" onClick={() => moveWeek(1)} aria-label="Semana siguiente">›</button>
      </div>

      <div className="flex gap-2 -mt-1">
        <button className="btn btn-ghost flex-1 !min-h-10 text-sm" onClick={() => setTool('copy')}>📋 Copiar semana anterior</button>
        <button className="btn btn-ghost flex-1 !min-h-10 text-sm" onClick={() => setTool('work')}>💼 Trabajo de la semana</button>
      </div>
      <CopyWeekSheet open={tool === 'copy'} onClose={() => setTool(null)} data={data} weekStart={weekStart} />
      <WorkPlannerSheet open={tool === 'work'} onClose={() => setTool(null)} data={data} weekStart={weekStart} meId={meId} />

      <div className="grid grid-cols-7 gap-1" role="tablist">
        {plan.days.map((d) => {
          const sel = d.date === date;
          const isToday = d.date === today;
          return (
            <button
              key={d.date}
              role="tab"
              aria-selected={sel}
              onClick={() => setDate(d.date)}
              className="relative rounded-xl py-1.5 flex flex-col items-center"
              style={{ background: sel ? 'var(--color-brand)' : 'var(--card)', color: sel ? 'white' : undefined, border: `1px solid ${isToday && !sel ? 'var(--color-brand)' : 'var(--line)'}` }}
            >
              <span className="text-xs font-semibold">{S.weekdaysShort[weekday(d.date)]}</span>
              <span className="text-lg font-bold leading-none">{Number(d.date.slice(8))}</span>
              {d.hasConflict && <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full" style={{ background: 'var(--conflict)', boxShadow: '0 0 0 2px var(--card)' }} aria-label="hay conflictos" />}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
        {meId && <button className="chip font-semibold" aria-pressed={same([meId])} onClick={() => setFilter([meId])}>🙋 Yo</button>}
        <button className="chip" aria-pressed={all} onClick={() => setFilter([])}>👨‍👩‍👧 {S.all}</button>
        {people.length > 1 && <button className="chip" aria-pressed={!all && same(people.map((p) => p.id))} onClick={() => setFilter(people.map((p) => p.id))}>🧑 Personas</button>}
        {pets.length > 0 && <button className="chip" aria-pressed={!all && same(pets.map((p) => p.id))} onClick={() => setFilter(pets.map((p) => p.id))}>🐾 Mascotas</button>}
      </div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 -mt-1">
        {sorted.map((m) => (
          <button key={m.id} className="chip !pl-1" aria-pressed={!all && sel.has(m.id)} onClick={() => toggle(m.id)} title="Toca varios para combinarlos">
            <Avatar member={m} size={26} /> {m.name}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold first-letter:uppercase">{dayLabel(day.date)}</h2>
        <div className="w-40"><Segmented value={mode} onChange={setMode} options={[{ value: 'list', label: S.list }, { value: 'ribbon', label: S.ribbon }]} /></div>
      </div>

      {mode === 'ribbon' ? (
        <Ribbon day={day} members={ribbonMembers} nowMin={day.date === today ? nowMin : undefined} onOpen={ui.openBlock} />
      ) : visible.length === 0 ? (
        <div className="card p-6 text-center muted">
          Nada en la agenda este día.
          <div className="mt-3"><button className="btn btn-primary" onClick={() => ui.openEntry({ date: day.date, memberId: single })}>+ {S.add}</button></div>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((b) => (
            <BlockRow
              key={b.id}
              block={b}
              byId={byId}
              viewerId={single ?? (filter.length === 0 ? undefined : meId ?? undefined)}
              badges={badgesFor(data, b)}
              past={b.date < today || (b.date === today && b.end <= nowMin)}
              onOpen={() => ui.openBlock(b)}
              onToggleDone={b.sourceType === 'task' ? () => toggleTaskDone(data, b) : undefined}
            />
          ))}
        </ul>
      )}

      {plan.unplacedTasks.length > 0 && (
        <section className="card p-4 mt-2" style={{ borderStyle: 'dashed' }}>
          <h3 className="font-bold">🧩 {S.toReplan}</h3>
          <p className="text-sm muted mb-2">{S.toReplanHelp}</p>
          <ul className="flex flex-col gap-2">
            {plan.unplacedTasks.map((u, i) => (
              <li key={`${u.task.id}-${i}`} className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  {u.task.icon} <b>{u.task.title}</b>
                  <span className="text-xs muted"> · faltan {u.remainingMin} min{u.date ? ` · ${shortDate(u.date)}` : ''}</span>
                </span>
                <button className="btn btn-ghost !min-h-9 text-sm" onClick={() => ui.openEntry({ editId: u.task.id, kind: 'task' })}>Recolocar</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function startOf(date: string) {
  return addDays(date, -((weekday(date) + 6) % 7));
}
