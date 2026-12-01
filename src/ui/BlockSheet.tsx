import { useState } from 'react';
import type { Commitment, HouseData, RoutineException, ScheduledBlock } from '../core/model';
import { uid } from '../core/ids';
import { fmt } from '../core/time';
import { dayLabel, S } from '../i18n';
import { remove, upsert } from '../store';
import { Avatar, MemberPicker, Sheet } from './controls';
import { useMembers, useUi } from './ctx';
import { toggleTaskDone } from './doneToggle';

export function BlockSheet({ block, data, onClose }: { block: ScheduledBlock | null; data: HouseData; onClose: () => void }) {
  return (
    <Sheet open={!!block} onClose={onClose} title={block ? `${block.icon ?? ''} ${block.title}`.trim() : ''}>
      {block && <Body b={block} data={data} onClose={onClose} />}
    </Sheet>
  );
}

function Body({ b, data, onClose }: { b: ScheduledBlock; data: HouseData; onClose: () => void }) {
  const ui = useUi();
  const { byId, carers } = useMembers(data);
  const [mode, setMode] = useState<'none' | 'reassign' | 'move'>('none');
  const [ns, setNs] = useState(fmt(b.start));
  const [ne, setNe] = useState(fmt(b.end));
  const member = byId.get(b.memberId);
  const carer = b.caregiverId ? byId.get(b.caregiverId) : undefined;

  const routine = b.sourceType === 'routine' ? data.routines.find((r) => r.id === b.sourceId) : undefined;
  const commitment = b.sourceType === 'commitment' ? data.commitments.find((c) => c.id === b.sourceId) : undefined;
  const exception = routine ? data.exceptions.find((e) => e.routineId === routine.id && e.date === b.date) : undefined;

  const addException = (e: Omit<RoutineException, 'id' | 'householdId' | 'routineId' | 'date'>) => {
    if (exception) remove('exceptions', exception.id);
    upsert<RoutineException>('exceptions', { id: uid('ex'), householdId: data.household.id, routineId: routine!.id, date: b.date, ...e });
    onClose();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="card p-3 flex items-center gap-3">
        <Avatar member={member} size={40} />
        <div className="min-w-0">
          <div className="font-semibold">{member?.name} · <span className="capitalize">{dayLabel(b.date)}</span></div>
          <div className="text-sm muted">{fmt(b.start)} – {fmt(b.end)} · {S.levels[b.level]}</div>
          {carer && <div className="text-sm font-semibold mt-0.5">🤝 {S.withX(carer.name)}</div>}
        </div>
      </div>
      {b.warning && (
        <div className={`card p-3 text-sm font-semibold ${b.severity === 'conflict' ? 'conflict conflict-bg' : 'warn warn-bg'}`}>⚠️ {b.warning}</div>
      )}

      {routine && (
        <>
          {exception && (
            <button className="btn btn-ghost" onClick={() => { remove('exceptions', exception.id); onClose(); }}>↩️ Deshacer el cambio de hoy</button>
          )}
          <button className="btn btn-ghost" onClick={() => addException({ action: 'skip' })}>🚫 Hoy no se hace</button>
          {routine.needsCare && (
            <button className="btn btn-ghost" onClick={() => setMode(mode === 'reassign' ? 'none' : 'reassign')}>🤝 Hoy lo hace otra persona</button>
          )}
          {mode === 'reassign' && (
            <div className="card p-3">
              <MemberPicker members={carers} value={undefined} onChange={(id) => id && addException({ action: 'reassign', caregiverId: id })} />
            </div>
          )}
          <button className="btn btn-ghost" onClick={() => setMode(mode === 'move' ? 'none' : 'move')}>🕒 Cambiar la hora solo hoy</button>
          {mode === 'move' && (
            <div className="card p-3 flex items-end gap-2">
              <label className="flex-1 text-sm">Desde<input type="time" className="field" value={ns} onChange={(e) => setNs(e.target.value)} /></label>
              <label className="flex-1 text-sm">Hasta<input type="time" className="field" value={ne} onChange={(e) => setNe(e.target.value)} /></label>
              <button className="btn btn-primary" onClick={() => addException({ action: 'move', newStart: ns, newEnd: ne })}>OK</button>
            </div>
          )}
          <button className="btn btn-ghost" onClick={() => { onClose(); ui.openEntry({ kind: 'routine', editId: routine.id }); }}>✏️ Editar la rutina (todos los días)</button>
        </>
      )}

      {commitment && (
        <>
          <button className="btn btn-ghost" onClick={() => { onClose(); ui.openEntry({ kind: 'commitment', editId: commitment.id }); }}>✏️ {S.edit}</button>
          {commitment.repeatWeekly && (
            <button className="btn btn-ghost" onClick={() => {
              upsert<Commitment>('commitments', { ...commitment, skipDates: [...(commitment.skipDates ?? []), b.date] });
              onClose();
            }}>🚫 Quitar solo este día</button>
          )}
          <button className="btn btn-danger" onClick={() => {
            if (confirm(commitment.repeatWeekly ? '¿Borrar todas las repeticiones?' : '¿Borrar?')) { remove('commitments', commitment.id); onClose(); }
          }}>🗑️ {commitment.repeatWeekly ? 'Borrar todas las semanas' : S.delete}</button>
        </>
      )}

      {b.sourceType === 'task' && (
        <>
          <button className="btn btn-primary" onClick={() => { toggleTaskDone(data, b); onClose(); }}>{b.done ? '↩️ Marcar como pendiente' : '✓ Marcar como hecha'}</button>
          <button className="btn btn-ghost" onClick={() => { onClose(); ui.openEntry({ kind: 'task', editId: b.sourceId }); }}>✏️ {S.edit}</button>
          <button className="btn btn-danger" onClick={() => { if (confirm('¿Borrar la tarea?')) { remove('tasks', b.sourceId); onClose(); } }}>🗑️ {S.delete}</button>
        </>
      )}
    </div>
  );
}
