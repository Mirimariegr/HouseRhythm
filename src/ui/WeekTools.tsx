import { useMemo, useState } from 'react';
import { isAway, type Commitment, type HouseData, type Member, type Task, type Template } from '../core/model';
import { copyCandidates, shiftCopies } from '../core/copyWeek';
import { uid } from '../core/ids';
import { addDays, fmt, weekDates, weekday } from '../core/time';
import { S, shortDate, t, t as tx } from '../i18n';
import { getState, remove, upsert } from '../store';
import { awaitingAccount } from '../core/pending';
import { Avatar, MemberPicker, Sheet } from './controls';
import { useMembers, useUi } from './ctx';

/** Copiar a esta semana lo puntual de la semana anterior, con vista previa. */
export function CopyWeekSheet({ open, onClose, data, weekStart }: { open: boolean; onClose: () => void; data: HouseData; weekStart: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={t('Copiar la semana anterior')}>
      {open && <CopyWeek data={data} weekStart={weekStart} onClose={onClose} />}
    </Sheet>
  );
}

function CopyWeek({ data, weekStart, onClose }: { data: HouseData; weekStart: string; onClose: () => void }) {
  const from = addDays(weekStart, -7);
  const cands = useMemo(() => copyCandidates(data, from), [data, from]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(cands.filter((c) => !c.duplicate).map((c) => c.item.id)));
  const { byId } = useMembers(data);
  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const apply = () => {
    const out = shiftCopies(cands.filter((c) => sel.has(c.item.id)), () => uid('cp'));
    out.commitments.forEach((c) => upsert('commitments', c));
    out.tasks.forEach((t) => upsert('tasks', t));
    onClose();
  };

  if (cands.length === 0) {
    return <p className="muted">{t('La semana del ')}{shortDate(from)}{t(' no tiene trabajos, citas ni tareas puntuales que copiar. Las rutinas y lo que se repite cada semana ya aparece solo.')}</p>;
  }
  return (
    <div>
      <p className="text-sm muted mb-3">{t('De la semana del ')}{shortDate(from)} a esta. Desmarca lo que no se repite; luego podrás editar lo que cambie.</p>
      <ul className="flex flex-col gap-2">
        {cands.map((c) => {
          const m = byId.get(c.item.memberId ?? '');
          const when = c.type === 'commitment'
            ? `${S.weekdaysLong[weekday(c.date)]} → ${shortDate(addDays(c.date, 7))} · ${c.item.start}–${c.item.end}`
            : c.date ? tx('{v0} · {durationMin} min', { v0: S.weekdaysLong[weekday(c.date)], durationMin: c.item.durationMin }) : tx('cuando haya hueco · {durationMin} min', { durationMin: c.item.durationMin });
          return (
            <li key={c.item.id}>
              <label className="card p-3 flex items-center gap-3 cursor-pointer">
                <input type="checkbox" className="w-5 h-5 shrink-0" checked={sel.has(c.item.id)} onChange={() => toggle(c.item.id)} />
                {m && <Avatar member={m} size={30} />}
                <span className="min-w-0">
                  <span className="block font-semibold">{c.item.icon} {c.item.title}</span>
                  <span className="block text-xs muted">{when}{c.duplicate ? tx(' · ya está copiado') : ''}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <button className="btn btn-primary w-full mt-4" disabled={sel.size === 0} onClick={apply}>{t('Copiar ')}{sel.size} {sel.size === 1 ? 'cosa' : 'cosas'}</button>
    </div>
  );
}

/** Planificar el trabajo de la semana de una persona con un toque por día. */
export function WorkPlannerSheet({ open, onClose, data, weekStart, meId }: { open: boolean; onClose: () => void; data: HouseData; weekStart: string; meId: string | null }) {
  return (
    <Sheet open={open} onClose={onClose} title={t('Trabajo de la semana')}>
      {open && <WorkPlanner data={data} weekStart={weekStart} meId={meId} onClose={onClose} />}
    </Sheet>
  );
}

function WorkPlanner({ data, weekStart, meId, onClose }: { data: HouseData; weekStart: string; meId: string | null; onClose: () => void }) {
  const ui = useUi();
  const { people } = useMembers(data);
  const [personId, setPersonId] = useState<string | undefined>(meId ?? people[0]?.id);
  const person = people.find((p) => p.id === personId);
  const shifts = data.templates.filter(
    (t) => t.kind === 'commitment' && t.category === 'trabajo' && t.start && t.end && (!t.memberId || t.memberId === personId),
  );
  const shiftIds = new Set(shifts.map((t) => t.id));
  const current = (date: string) => data.commitments.find((c) => c.memberId === personId && c.date === date && !c.repeatWeekly && c.templateId && shiftIds.has(c.templateId));

  const pick = (date: string, t: Template | null, m: Member) => {
    const cur = current(date);
    if (cur) remove('commitments', cur.id);
    if (!t) return;
    upsert<Commitment>('commitments', {
      id: uid('cmt'), householdId: data.household.id, memberId: m.id, title: t.displayTitle, icon: t.icon, date,
      start: t.start!, end: t.end!, repeatWeekly: false, templateId: t.id, travelBefore: t.travelBefore, travelAfter: t.travelAfter,
    });
  };

  return (
    <div>
      <MemberPicker members={people} value={personId} onChange={setPersonId} />
      {shifts.length === 0 ? (
        <p className="text-sm muted mt-4">{person?.name}{t(' aún no tiene horarios de trabajo. Créalos con el botón de abajo, por ejemplo «Hospital mañana» de 06:00 a 16:00. Luego aquí bastará un toque por día.')}</p>
      ) : person && (
        <ul className="flex flex-col gap-3 mt-4">
          {weekDates(weekStart).map((date) => {
            const cur = current(date);
            return (
              <li key={date}>
                <div className="text-sm font-bold mb-1 first-letter:uppercase">{S.weekdaysLong[weekday(date)]} {Number(date.slice(8))}</div>
                <div className="flex flex-wrap gap-1.5">
                  <button className="chip" aria-pressed={!cur} onClick={() => pick(date, null, person)}>{t('Libre')}</button>
                  {shifts.map((t) => (
                    <button key={t.id} className="chip" aria-pressed={cur?.templateId === t.id} onClick={() => pick(date, t, person)}>
                      {t.icon} {t.name.replace(/^Trabajo /, '')} <span className="text-xs opacity-75">{t.start}–{t.end}</span>
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {person && (
        <button className="btn btn-ghost w-full mt-5" onClick={() => ui.openTemplate({
          id: uid('tpl'), householdId: data.household.id, kind: 'commitment', category: 'trabajo', name: '', displayTitle: 'Trabajo',
          icon: '💼', start: '08:00', end: '16:00', memberId: person.id, aliases: [], travelBefore: 0, travelAfter: 0, needsCare: false,
        })}>{t('+ Crear horario de trabajo para ')}{person.name}</button>
      )}
      <button className="btn btn-primary w-full mt-2" onClick={onClose}>{t('Listo')}</button>
      <p className="text-xs muted mt-2">{t('Las reuniones sueltas se añaden con el botón +.')}</p>
    </div>
  );
}

/** Asignar a mano una tarea pendiente: a quién y (opcional) qué día. */
export function AssignSheet({ taskId, onClose, data, date, at }: { taskId: string | null; onClose: () => void; data: HouseData; date: string; at?: { date: string; start: number } }) {
  const task = data.tasks.find((t) => t.id === taskId);
  return (
    <Sheet open={!!task} onClose={onClose} title={task ? tx('Asignar «{title}»', { title: task.title }) : ''}>
      {task && <Assign key={task.id} task={task} data={data} date={date} onClose={onClose} at={at} />}
    </Sheet>
  );
}

function Assign({ task, data, date, onClose, at }: { task: Task; data: HouseData; date: string; onClose: () => void; at?: { date: string; start: number } }) {
  const { carers } = useMembers(data);
  const [day, setDay] = useState<string>(at?.date ?? task.date ?? '');
  const [who, setWho] = useState<string | undefined>();
  const when = day || date;
  const pool = task.candidates?.length ? carers.filter((c) => task.candidates!.includes(c.id)) : carers;
  const available = pool.filter((c) => !isAway(c, when));
  const away = pool.filter((c) => isAway(c, when));
  return (
    <div>
      {at && <p className="text-sm mb-3 panel p-2.5">{t('Lo pones el')} <b>{shortDate(at.date)}</b> {t('a las')} <b className="mono">{fmt(at.start)}</b>.</p>}
      <p className="text-sm font-semibold mb-2">{t('¿Quién se encarga?')}</p>
      <MemberPicker members={available} value={who} onChange={setWho} />
      {away.length > 0 && <p className="text-xs muted mt-2">{t('Fuera ese día: ')}{away.map((a) => a.name).join(', ')}.</p>}
      {(() => { const w = available.find((c) => c.id === who); return w && awaitingAccount(w) && getState().mode === 'supabase' ? <p className="text-xs mt-2" style={{ color: 'var(--warn)' }}>{w.name}{t(' aún no ha entrado con su cuenta: quedará pendiente hasta que la confirme.')}</p> : null; })()}
      <p className="text-sm font-semibold mt-4 mb-1">{t('¿Qué día?')} <span className="muted font-normal">(opcional)</span></p>
      <input id="assign-day" type="date" className="field" value={day} onChange={(e) => setDay(e.target.value)} />
      <p className="text-xs muted mt-1">{t('Si lo dejas vacío, la app le busca hueco esta semana.')}</p>
      <button className="btn btn-primary w-full mt-5" disabled={!who} onClick={() => {
        const pin = at && day === at.date ? { windowStart: fmt(at.start), windowEnd: fmt(Math.min(at.start + task.durationMin, 24 * 60 - 1)), accepted: true, splittable: false } : {};
        upsert<Task>('tasks', { ...task, ...pin, assigneeId: who, date: day || task.date, weekOf: day ? undefined : task.weekOf });
        onClose();
      }}>{t('Asignar')}</button>
    </div>
  );
}
