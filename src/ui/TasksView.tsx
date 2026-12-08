import { useMemo, useState } from 'react';
import type { HouseData, ScheduledBlock, Task, WeekPlan } from '../core/model';
import { uid } from '../core/ids';
import { addDays, fmt, startOfWeek, weekday } from '../core/time';
import { dayLabel, S, shortDate } from '../i18n';
import { defaultIcon } from '../core/library';
import { upsert } from '../store';
import { Avatar, Segmented } from './controls';
import { useMembers, useUi, useWeekPlan } from './ctx';
import { toggleTaskDone } from './doneToggle';
import { acceptBlock } from './accept';
import { Icon } from './icons';
import { AssignSheet } from './WeekTools';
import { GoalsCard } from './Goals';
import { RulesView } from './RulesView';
import { pendingLabel, WaitingForOthers } from './Pending';

type Mode = 'none' | 'auto' | 'me';

/** Tareas: apuntarlas rápido y ver qué queda por hacer esta semana. */
export function TasksView({ data, today, meId }: { data: HouseData; plan?: WeekPlan; today: string; meId: string | null }) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const plan = useWeekPlan(data, weekStart, today);
  const isThisWeek = weekStart === startOfWeek(today);
  const from = isThisWeek ? today : weekStart;
  const ui = useUi();
  const { byId } = useMembers(data);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<Mode>('none');
  const [dur, setDur] = useState(30);
  const [assign, setAssign] = useState<string | null>(null);
  const [saved, setSaved] = useState('');

  const add = () => {
    const title = text.trim();
    if (!title) return;
    const t: Task = {
      id: uid('tsk'), householdId: data.household.id, title, durationMin: dur, weekOf: weekStart,
      windowStart: '08:00', windowEnd: '21:00', done: false,
      assigneeId: mode === 'me' ? meId ?? undefined : undefined, autoAssign: mode === 'auto',
    };
    upsert<Task>('tasks', t);
    setText('');
    setSaved(title);
    setTimeout(() => setSaved(''), 2500);
  };

  // Bloques de tareas de esta semana, desde hoy, por día.
  const byDay = useMemo(() => {
    return plan.days
      .filter((d) => d.date >= from)
      .map((d) => ({ date: d.date, blocks: d.blocks.filter((b) => b.sourceType === 'task' && !b.done) }))
      .filter((d) => d.blocks.length > 0);
  }, [plan, from]);
  const doneBlocks = plan.days.flatMap((d) => d.blocks.filter((b) => b.sourceType === 'task' && b.done));
  // Más adelante: tareas con fecha o semana posterior a la que se ve.
  const weekEnd = addDays(weekStart, 6);
  const later = useMemo(() => {
    const open = data.tasks.filter((t) => !t.done && !t.tripId && !t.repeatWeekdays?.length);
    const items = open
      .map((t) => ({ t, key: t.date ?? t.weekOf }))
      .filter((x): x is { t: Task; key: string } => !!x.key && (x.t.date ? x.key > weekEnd : x.key > weekStart))
      .sort((a, b) => a.key.localeCompare(b.key));
    return items;
  }, [data.tasks, weekStart, weekEnd]);
  // Sin fecha: no tienen día ni semana; se van colocando en la semana actual.
  const undated = useMemo(() => {
    const shown = new Set<string>([
      ...plan.days.flatMap((d) => d.blocks.map((b) => b.sourceId)),
      ...plan.pendingTasks.map((t) => t.id),
      ...plan.unplacedTasks.map((u) => u.task.id),
    ]);
    return data.tasks.filter((t) => !t.done && !t.tripId && !t.date && !t.weekOf && !t.repeatWeekdays?.length && !(isThisWeek && shown.has(t.id)));
  }, [data.tasks, plan, isThisWeek]);
  const who = (b: ScheduledBlock) => byId.get(b.caregiverId ?? b.memberId);

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-8">
    <div className="flex flex-col gap-4 lg:sticky lg:top-16">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="eyebrow">{isThisWeek ? 'Esta semana' : 'Semana'}</div>
          <h2 className="text-2xl font-bold leading-tight">{shortDate(weekStart)} – {shortDate(addDays(weekStart, 6))}</h2>
        </div>
        <div className="flex gap-1.5">
          <button className="w-10 h-10 rounded-full flex items-center justify-center panel" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Semana anterior"><Icon name="left" size={18} /></button>
          {!isThisWeek && <button className="h-10 px-3 rounded-full panel text-sm font-semibold" onClick={() => setWeekStart(startOfWeek(today))}>Hoy</button>}
          <button className="w-10 h-10 rounded-full flex items-center justify-center panel" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Semana siguiente"><Icon name="right" size={18} /></button>
        </div>
      </div>
      <section className="card p-4">
        <h2 className="text-xl font-bold mb-2">Apuntar una tarea{isThisWeek ? '' : ' para esa semana'}</h2>
        <div className="flex gap-2">
          <input id="task-quick" className="field" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Limpiar el baño, poner lavadora…" />
          <button className="btn btn-primary !px-3.5" disabled={!text.trim()} onClick={add} aria-label="Añadir tarea"><Icon name="plus" size={20} /></button>
        </div>
        <div className="mt-3">
          <Segmented value={mode} onChange={setMode} options={[
            { value: 'none', label: 'Sin asignar' },
            { value: 'auto', label: 'Quien esté libre' },
            ...(meId ? [{ value: 'me' as const, label: 'Para mí' }] : []),
          ]} />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {[15, 30, 45, 60, 90].map((m) => <button key={m} className="chip text-sm" aria-pressed={dur === m} onClick={() => setDur(m)}>{m} min</button>)}
        </div>
        <div className="flex items-center justify-between mt-3 min-h-6">
          <span className="text-sm font-semibold" style={{ color: 'var(--brand)' }}>{saved && `«${saved}» apuntada`}</span>
          <button className="text-sm underline muted" onClick={() => ui.openEntry({ kind: 'task', title: text.trim() || undefined, date: isThisWeek ? undefined : weekStart, weekOnly: true })}>Más opciones</button>
        </div>
      </section>

      <GoalsCard data={data} weekStart={weekStart} today={today} meId={meId} />
    </div>
    <div className="flex flex-col gap-4 min-w-0">

      {plan.pendingTasks.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="text-lg font-bold">Sin asignar</h3>
            <span className="text-sm muted">{plan.pendingTasks.length}</span>
          </div>
          <ul className="card divide-y line">
            {plan.pendingTasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 p-3 line">
                <button className="flex-1 min-w-0 text-left" onClick={() => ui.openEntry({ kind: 'task', editId: t.id })}>
                  <span className="font-medium">{t.icon} {t.title}</span>
                  <span className="block text-xs muted">{t.durationMin} min{t.date ? ` · ${shortDate(t.date)}` : ' · esta semana'}</span>
                </button>
                <button className="btn btn-ghost !min-h-9 text-sm" onClick={() => setAssign(t.id)}>Asignar</button>
              </li>
            ))}
          </ul>
          <button className="btn btn-primary w-full mt-2" onClick={() => ui.openOrganizer('Toca asignar las tareas pendientes')}><Icon name="chat" size={18} /> Que el organizador las reparta</button>
        </section>
      )}

      <section>
        <h3 className="text-lg font-bold mb-2">{isThisWeek ? 'Por hacer esta semana' : 'Por hacer esa semana'}</h3>
        {byDay.length === 0 ? (
          <div className="panel p-5 text-center muted">{isThisWeek ? 'No hay tareas pendientes a partir de hoy.' : 'No hay tareas esa semana todavía.'}</div>
        ) : (
          <div className="flex flex-col gap-3">
            {byDay.map((d) => (
              <div key={d.date}>
                <div className="eyebrow mb-1 first-letter:uppercase">{d.date === today ? 'Hoy' : dayLabel(d.date)}</div>
                <ul className="card divide-y line">
                  {d.blocks.map((b) => {
                    const m = who(b);
                    return (
                      <li key={b.id} className="flex items-center gap-3 p-3 line">
                        <button onClick={() => toggleTaskDone(data, b)} aria-label="Marcar como hecha"
                          className="w-7 h-7 rounded-full border-2 shrink-0" style={{ borderColor: 'var(--line)' }} />
                        <button className="flex-1 min-w-0 text-left" onClick={() => ui.openBlock(b)}>
                          <span className="font-medium">{b.icon} {b.title}</span>
                          <span className="block text-xs muted">
                            {b.suggested && <span className="font-bold" style={{ color: 'var(--brand)' }}>Sugerencia · </span>}
                            <span className="mono">{fmt(b.start)}–{fmt(b.end)}</span>{m ? ` · ${m.name}` : ''}
                            {pendingLabel(data, b.sourceId) && <span className="font-semibold" style={{ color: 'var(--warn)' }}> · {pendingLabel(data, b.sourceId)}</span>}
                          </span>
                        </button>
                        {b.suggested && (
                          <button className="btn btn-soft !min-h-8 !px-2.5 text-xs" onClick={() => acceptBlock(data, b)}>Aceptar</button>
                        )}
                        {m && <Avatar member={m} size={28} />}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <WaitingForOthers data={data} />

      {later.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="text-lg font-bold">Más adelante</h3>
            <span className="text-sm muted">{later.length}</span>
          </div>
          <ul className="card divide-y line">
            {later.map(({ t, key }) => {
              const m = byId.get(t.assigneeId ?? t.memberId ?? '');
              return (
                <li key={t.id} className="flex items-center gap-3 p-3 line">
                  <button className="flex-1 min-w-0 text-left" onClick={() => ui.openEntry({ kind: 'task', editId: t.id })}>
                    <span className="font-medium">{t.icon ?? defaultIcon(t.title, 'task')} {t.title}</span>
                    <span className="block text-xs muted first-letter:uppercase">
                      {t.date ? dayLabel(t.date) : `Semana del ${shortDate(key)}`} · {t.durationMin} min{m ? ` · ${m.name}` : t.autoAssign ? ' · quien esté libre' : ' · sin asignar'}
                    </span>
                  </button>
                  <button className="btn btn-ghost !min-h-9 text-sm" onClick={() => setWeekStart(startOfWeek(key))}>Ver</button>
                  {m && <Avatar member={m} size={28} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {undated.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between mb-1">
            <h3 className="text-lg font-bold">Sin fecha</h3>
            <span className="text-sm muted">{undated.length}</span>
          </div>
          <p className="text-sm muted mb-2">Se colocan solas en la semana actual cuando hay hueco.</p>
          <ul className="card divide-y line">
            {undated.map((t) => (
              <li key={t.id} className="flex items-center gap-3 p-3 line">
                <button className="flex-1 min-w-0 text-left" onClick={() => ui.openEntry({ kind: 'task', editId: t.id })}>
                  <span className="font-medium">{t.icon ?? defaultIcon(t.title, 'task')} {t.title}</span>
                  <span className="block text-xs muted">{t.durationMin} min</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.unplacedTasks.length > 0 && (
        <section className="panel p-4" style={{ borderStyle: 'dashed' }}>
          <h3 className="font-bold">{S.toReplan}</h3>
          <p className="text-sm muted mb-2">{S.toReplanHelp}</p>
          <ul className="flex flex-col gap-1.5">
            {plan.unplacedTasks.map((u, i) => (
              <li key={`${u.task.id}-${i}`} className="flex items-center justify-between gap-2">
                <span className="text-sm">{u.task.icon} <b>{u.task.title}</b> <span className="muted">· faltan {u.remainingMin} min</span></span>
                <button className="btn btn-soft !min-h-8 text-sm" onClick={() => ui.openEntry({ kind: 'task', editId: u.task.id })}>Recolocar</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {doneBlocks.length > 0 && (
        <details className="panel p-3">
          <summary className="font-semibold cursor-pointer">Hechas {isThisWeek ? 'esta' : 'esa'} semana ({doneBlocks.length})</summary>
          <ul className="flex flex-col gap-1.5 mt-2">
            {doneBlocks.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="line-through muted">{b.icon} {b.title} · {S.weekdaysShort[weekday(b.date)]}</span>
                <button className="underline text-xs" onClick={() => toggleTaskDone(data, b)}>Deshacer</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="panel p-3">
        <summary className="font-semibold cursor-pointer">Todas las tareas · editar o borrar varias</summary>
        <div className="mt-3"><RulesView data={data} only="task" /></div>
      </details>
    </div>
      <AssignSheet taskId={assign} onClose={() => setAssign(null)} data={data} date={today} />
    </div>
  );
}
