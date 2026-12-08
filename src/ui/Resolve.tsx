import { useState } from 'react';
import { isAway } from '../core/model';
import type { Commitment, HouseData, RoutineException, ScheduledBlock, Task } from '../core/model';
import { uid } from '../core/ids';
import { addDays, fmt } from '../core/time';
import { remove, showToast, upsert } from '../store';
import { useUi } from './ctx';

type Action = { label: string; run: () => void; primary?: boolean };

/** Acciones rápidas para un bloque que no encaja. Cada una se puede deshacer. */
export function quickActions(data: HouseData, b: ScheduledBlock, meId: string, dayBlocks: ScheduledBlock[] = []): Action[] {
  const date = b.occurrence ?? b.date;
  const me = data.members.find((m) => m.id === meId);
  const out: Action[] = [];
  const canCare = me?.kind === 'person' && me.canCare;

  if (b.sourceType === 'routine') {
    const r = data.routines.find((x) => x.id === b.sourceId);
    if (!r) return out;
    const prev = data.exceptions.find((e) => e.routineId === r.id && e.date === date);
    const put = (e: Omit<RoutineException, 'id' | 'householdId' | 'routineId' | 'date'>, msg: string) => {
      if (prev) remove('exceptions', prev.id);
      const ex: RoutineException = { id: uid('ex'), householdId: data.household.id, routineId: r.id, date, ...e };
      upsert<RoutineException>('exceptions', ex);
      showToast(msg, () => { remove('exceptions', ex.id); if (prev) upsert<RoutineException>('exceptions', prev); });
    };
    if (r.needsCare) {
      const busy = (id: string) => isAway(data.members.find((m) => m.id === id), b.date) || dayBlocks.some((x) => x.id !== b.id
        && (x.caregiverId === id || (x.memberId === id && !x.caregiverId)) && x.start < b.end && b.start < x.end);
      const carers = data.members.filter((m) => m.kind === 'person' && m.canCare && !m.inactive && m.id !== r.memberId);
      if (canCare && !busy(meId)) out.push({ label: 'Lo hago yo', primary: true, run: () => put({ action: 'reassign', caregiverId: meId }, `«${b.title}» lo haces tú hoy`) });
      for (const m of carers) {
        if (m.id !== meId && !busy(m.id)) out.push({ label: `Lo hace ${m.name}`, primary: out.length === 0, run: () => put({ action: 'reassign', caregiverId: m.id }, `«${b.title}» lo hace ${m.name} hoy`) });
      }
      if (canCare && busy(meId)) out.push({ label: 'Lo hago yo igualmente', run: () => put({ action: 'reassign', caregiverId: meId }, `«${b.title}» lo haces tú hoy, aunque coincide con otra cosa`) });
    }
    out.push({ label: 'Saltar hoy', run: () => put({ action: 'skip' }, `«${b.title}» no se hace hoy`) });
  } else if (b.sourceType === 'task') {
    const t = data.tasks.find((x) => x.id === b.sourceId);
    if (!t) return out;
    const save = (next: Task, msg: string) => { upsert<Task>('tasks', next); showToast(msg, () => upsert<Task>('tasks', t)); };
    if (canCare && b.caregiverId !== meId && (b.caregiverId ?? b.memberId) !== meId) {
      out.push({ label: 'Lo hago yo', primary: true, run: () => save({ ...t, assigneeId: meId, autoAssign: false, accepted: false }, `«${t.title}» es tuya`) });
    }
    if (!t.repeatWeekdays?.length) {
      out.push({ label: 'Mañana', run: () => save({ ...t, date: addDays(b.date, 1), weekOf: undefined, accepted: false }, `«${t.title}» pasa a mañana`) });
    }
  } else if (b.sourceType === 'commitment') {
    const c = data.commitments.find((x) => x.id === b.sourceId);
    if (c?.repeatWeekly) {
      out.push({ label: 'Saltar hoy', run: () => {
        upsert<Commitment>('commitments', { ...c, skipDates: [...(c.skipDates ?? []), date] });
        showToast(`«${c.title}» quitado solo hoy`, () => upsert<Commitment>('commitments', c));
      } });
    }
  }
  return out;
}

/** «Hay que resolver», versión suave: una cosa cada vez, con lo más probable a un toque. */
export function ResolveCard({ data, conflicts, meId, dayBlocks }: { data: HouseData; conflicts: ScheduledBlock[]; meId: string; dayBlocks: ScheduledBlock[] }) {
  const ui = useUi();
  const [later, setLater] = useState<Set<string>>(new Set());
  const left = conflicts.filter((b) => !later.has(b.id));
  if (conflicts.length === 0) return null;
  if (left.length === 0) {
    return (
      <button className="text-left text-sm muted underline self-start" onClick={() => setLater(new Set())}>
        {conflicts.length === 1 ? 'Queda 1 cosa que no encaja' : `Quedan ${conflicts.length} cosas que no encajan`} · verla
      </button>
    );
  }
  const b = left[0];
  const who = data.members.find((m) => m.id === b.memberId);
  const actions = quickActions(data, b, meId, dayBlocks);
  return (
    <section className="rounded-2xl p-4 warn-bg" style={{ boxShadow: 'inset 0 0 0 1.5px var(--warn)' }} aria-live="polite">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-bold">Una cosa no encaja</h3>
        {left.length > 1 && <span className="text-xs muted">1 de {left.length}</span>}
      </div>
      <p className="text-sm mt-1">
        <span className="mono font-medium">{fmt(b.start)}</span> · {b.icon} {b.title}{who && who.id !== meId ? ` (${who.name})` : ''}
      </p>
      {b.warning && <p className="text-sm muted mt-0.5">{b.warning}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        {actions.map((a) => (
          <button key={a.label} className={`btn ${a.primary ? 'btn-primary' : 'btn-ghost'} !min-h-10 text-sm`} onClick={a.run}>{a.label}</button>
        ))}
        <button className="btn btn-ghost !min-h-10 text-sm" onClick={() => ui.openBlock(b)}>Mover u otra cosa</button>
        <button className="btn btn-soft !min-h-10 text-sm" onClick={() => setLater(new Set([...later, b.id]))}>Luego</button>
      </div>
    </section>
  );
}
