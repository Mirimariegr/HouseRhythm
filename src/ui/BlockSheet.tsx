import { useState } from 'react';
import type { Commitment, HouseData, RoutineException, ScheduledBlock } from '../core/model';
import { uid } from '../core/ids';
import { canMove } from '../core/moveBlock';
import { fmt, isValidTime, nowIn, toMin } from '../core/time';
import { dayLabel, S, t } from '../i18n';
import { remove, upsert, removeMany } from '../store';
import { Avatar, ConfirmButton, MemberPicker, Sheet } from './controls';
import { Icon } from './icons';
import { useMembers, useUi } from './ctx';
import { toggleTaskDone } from './doneToggle';
import { acceptBlock } from './accept';
import { HowItWent } from './HowItWent';
import { ChecklistPanel, LinkedListPanel, LinkedTripPanel, NotesPanel } from './NotesPanel';
import { sourceOf } from './blockInfo';
import { useFeatures } from './features';

function creatorLine(data: HouseData, b: ScheduledBlock) {
  const src = sourceOf(data, b);
  if (!src?.createdBy) return null;
  const name = (id?: string) => data.members.find((m) => m.id === id)?.name;
  const by = name(src.createdBy);
  const upd = src.updatedBy && src.updatedBy !== src.createdBy ? name(src.updatedBy) : undefined;
  return <p className="text-xs muted -mt-1">{t('Creado por ')}{by ?? 'alguien'}{upd ? t(' · último cambio de {upd}', { upd }) : ''}</p>;
}

export function BlockSheet({ block, data, meId, onClose }: { block: ScheduledBlock | null; data: HouseData; meId: string | null; onClose: () => void }) {
  return (
    <Sheet open={!!block} onClose={onClose} title={block ? `${block.icon ?? ''} ${block.title}`.trim() : ''}>
      {block && <Body b={block} data={data} meId={meId} onClose={onClose} />}
    </Sheet>
  );
}

function Body({ b, data, meId, onClose }: { b: ScheduledBlock; data: HouseData; meId: string | null; onClose: () => void }) {
  const ui = useUi();
  const features = useFeatures();
  const { byId, carers } = useMembers(data);
  const [mode, setMode] = useState<'none' | 'reassign' | 'move'>('none');
  const [ns, setNs] = useState(fmt(b.start));
  const [ne, setNe] = useState(fmt(b.end));
  const [nd, setNd] = useState(b.date);
  const occurrence = b.occurrence ?? b.date;
  const movable = canMove(data, b);
  const member = byId.get(b.memberId);
  const carer = b.caregiverId ? byId.get(b.caregiverId) : undefined;

  const routine = b.sourceType === 'routine' ? data.routines.find((r) => r.id === b.sourceId) : undefined;
  const commitment = b.sourceType === 'commitment' ? data.commitments.find((c) => c.id === b.sourceId) : undefined;
  const exception = routine ? data.exceptions.find((e) => e.routineId === routine.id && e.date === occurrence) : undefined;
  const commitmentMove = commitment?.moves?.find((m) => m.from === occurrence);

  const addException = (e: Omit<RoutineException, 'id' | 'householdId' | 'routineId' | 'date'>) => {
    if (exception) remove('exceptions', exception.id);
    upsert<RoutineException>('exceptions', { id: uid('ex'), householdId: data.household.id, routineId: routine!.id, date: occurrence, ...e });
    onClose();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="card p-3 flex items-center gap-3">
        <Avatar member={member} size={40} />
        <div className="min-w-0">
          <div className="font-semibold">{member?.name} · <span className="capitalize">{dayLabel(b.date)}</span></div>
          <div className="text-sm muted">{fmt(b.start)} – {fmt(b.end)} · {S.levels[b.level]}</div>
          {carer && <div className="text-sm font-semibold mt-0.5">{S.withX(carer.name)}</div>}
        </div>
      </div>
      {creatorLine(data, b)}
      {b.warning && (
        <div className={`card p-3 text-sm font-semibold ${b.severity === 'conflict' ? 'conflict conflict-bg' : 'warn warn-bg'}`}>⚠️ {b.warning}</div>
      )}

      {features.howItWent && b.level !== 'travel' && !(b.sourceType === 'task') && (b.date < nowIn(data.household.timezone).date || (b.date === nowIn(data.household.timezone).date && b.start <= nowIn(data.household.timezone).min)) && (
        <HowItWent data={data} b={b} />
      )}
      {features.shop && <LinkedTripPanel data={data} block={b} />}
      {features.shop && <LinkedListPanel data={data} block={b} />}

      {b.sourceType === 'task' && (
        <>
          {b.suggested && (
            <div className="rounded-2xl p-3" style={{ background: 'var(--brand-soft)' }}>
              <p className="text-sm mb-2"><b>{t('Sugerencia de la app.')}</b> {t('Si te va bien, acéptala y se quedará a esta hora y con esta persona.')}</p>
              <button className="btn btn-primary w-full" onClick={() => { acceptBlock(data, b); onClose(); }}><Icon name="check" size={18} /> {t('Aceptar esta hora')}</button>
            </div>
          )}
          <button className={`btn ${b.suggested ? 'btn-ghost' : 'btn-primary'}`} onClick={() => { toggleTaskDone(data, b); onClose(); }}>{b.done ? t('Marcar como pendiente') : t('Marcar como hecha')}</button>
        </>
      )}
      {exception && (
        <button className="btn btn-ghost" onClick={() => { remove('exceptions', exception!.id); onClose(); }}><Icon name="undo" size={18} /> {t('Deshacer el cambio de este día')}</button>
      )}
      {commitmentMove && commitment && (
        <button className="btn btn-ghost" onClick={() => { upsert<Commitment>('commitments', { ...commitment, moves: commitment.moves!.filter((m) => m.from !== occurrence) }); onClose(); }}>
          <Icon name="undo" size={18} /> {t('Deshacer el cambio de este día')}
        </button>
      )}

      {movable && (
        <>
          <button className="btn btn-ghost" onClick={() => setMode(mode === 'move' ? 'none' : 'move')}><Icon name="clock" size={18} /> {t('Cambiar día u hora')}</button>
          {mode === 'move' && (
            <div className="panel p-3 flex flex-col gap-2">
              <label className="text-xs font-semibold">{t('Día')}<input type="date" className="field mt-1" value={nd} onChange={(e) => setNd(e.target.value || b.date)} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold min-w-0">{t('Empieza')}<input type="time" className="field mt-1 mono" value={ns}
                  onChange={(e) => { const v = e.target.value; setNs(v); if (isValidTime(v)) setNe(fmt(Math.min(1440, toMin(v) + (b.end - b.start)))); }} /></label>
                <label className="text-xs font-semibold min-w-0">{t('Termina')}<input type="time" className="field mt-1 mono" value={ne} onChange={(e) => setNe(e.target.value)} /></label>
              </div>
              <button className="btn btn-primary" disabled={!isValidTime(ns) || !isValidTime(ne) || toMin(ne) <= toMin(ns)}
                onClick={() => { ui.requestMove(b, nd, toMin(ns), toMin(ne)); onClose(); }}>{t('Guardar el cambio')}</button>
              {(routine || commitment?.repeatWeekly) && <p className="text-xs muted">{t('Se repite: te preguntaré si es solo este día o todos.')}</p>}
              <p className="text-xs muted">{t('También puedes mantener pulsado el bloque en la agenda y arrastrarlo.')}</p>
            </div>
          )}
        </>
      )}
      {routine && <button className="btn btn-ghost" onClick={() => addException({ action: 'skip' })}><Icon name="skip" size={18} /> {t('Hoy no se hace')}</button>}

      <NotesPanel data={data} block={b} meId={meId} />
      <ChecklistPanel data={data} block={b} onEdit={onClose} />
      <details className="group">
        <summary className="list-none cursor-pointer btn btn-ghost w-full !min-h-10 text-sm"><Icon name="menu" size={16} /> {t('Más opciones')}</summary>
        <div className="flex flex-col gap-3 mt-3">
          {routine && (
            <>
              {routine.needsCare && (
                <button className="btn btn-ghost" onClick={() => setMode(mode === 'reassign' ? 'none' : 'reassign')}><Icon name="swap" size={18} /> {t('Hoy lo hace otra persona')}</button>
              )}
              {mode === 'reassign' && (
                <div className="card p-3">
                  <MemberPicker members={carers} value={undefined} onChange={(id) => id && addException({ action: 'reassign', caregiverId: id })} />
                </div>
              )}
              <button className="btn btn-ghost" onClick={() => { onClose(); ui.openEntry({ kind: 'routine', editId: routine.id }); }}><Icon name="edit" size={18} /> {t('Editar la rutina (todos los días)')}</button>
            </>
          )}
          {commitment && (
            <>
              <button className="btn btn-ghost" onClick={() => { onClose(); ui.openEntry({ kind: 'commitment', editId: commitment.id }); }}><Icon name="edit" size={18} /> {commitment.repeatWeekly ? t('Editar el horario fijo (todos los días)') : S.edit}</button>
              {commitment.repeatWeekly && (
                <button className="btn btn-ghost" onClick={() => {
                  upsert<Commitment>('commitments', { ...commitment, skipDates: [...(commitment.skipDates ?? []), occurrence], moves: commitment.moves?.filter((m) => m.from !== occurrence) });
                  onClose();
                }}><Icon name="skip" size={18} /> {t('Quitar solo este día')}</button>
              )}
              <ConfirmButton onConfirm={() => { removeMany([{ coll: 'commitments', id: commitment.id }], t('«{title}» borrado', { title: commitment.title })); onClose(); }}><Icon name="trash" size={18} /> {commitment.repeatWeekly ? t('Borrar todas las semanas') : S.delete}</ConfirmButton>
            </>
          )}
          {b.sourceType === 'task' && (
            <>
              <button className="btn btn-ghost" onClick={() => { onClose(); ui.openEntry({ kind: 'task', editId: b.sourceId }); }}><Icon name="edit" size={18} /> {S.edit}</button>
              <ConfirmButton onConfirm={() => { removeMany([{ coll: 'tasks', id: b.sourceId }], t('«{title}» borrada', { title: b.title })); onClose(); }}><Icon name="trash" size={18} /> {S.delete}</ConfirmButton>
            </>
          )}
        </div>
      </details>
    </div>
  );
}
