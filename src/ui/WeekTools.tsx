import { useMemo, useState } from 'react';
import type { Commitment, HouseData, Member, Template } from '../core/model';
import { copyCandidates, shiftCopies } from '../core/copyWeek';
import { uid } from '../core/ids';
import { addDays, weekDates, weekday } from '../core/time';
import { S, shortDate } from '../i18n';
import { remove, upsert } from '../store';
import { Avatar, MemberPicker, Sheet } from './controls';
import { useMembers } from './ctx';

/** Copiar a esta semana lo puntual de la semana anterior, con vista previa. */
export function CopyWeekSheet({ open, onClose, data, weekStart }: { open: boolean; onClose: () => void; data: HouseData; weekStart: string }) {
  return (
    <Sheet open={open} onClose={onClose} title="Copiar la semana anterior">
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
    return <p className="muted">La semana del {shortDate(from)} no tiene trabajos, citas ni tareas puntuales que copiar. Las rutinas y lo que se repite cada semana ya aparece solo.</p>;
  }
  return (
    <div>
      <p className="text-sm muted mb-3">De la semana del {shortDate(from)} a esta. Desmarca lo que no se repite; luego podrás editar lo que cambie.</p>
      <ul className="flex flex-col gap-2">
        {cands.map((c) => {
          const m = byId.get(c.item.memberId ?? '');
          const when = c.type === 'commitment'
            ? `${S.weekdaysLong[weekday(c.date)]} → ${shortDate(addDays(c.date, 7))} · ${c.item.start}–${c.item.end}`
            : c.date ? `${S.weekdaysLong[weekday(c.date)]} · ${c.item.durationMin} min` : `cuando haya hueco · ${c.item.durationMin} min`;
          return (
            <li key={c.item.id}>
              <label className="card p-3 flex items-center gap-3 cursor-pointer">
                <input type="checkbox" className="w-5 h-5 shrink-0" checked={sel.has(c.item.id)} onChange={() => toggle(c.item.id)} />
                {m && <Avatar member={m} size={30} />}
                <span className="min-w-0">
                  <span className="block font-semibold">{c.item.icon} {c.item.title}</span>
                  <span className="block text-xs muted">{when}{c.duplicate ? ' · ya está copiado' : ''}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <button className="btn btn-primary w-full mt-4" disabled={sel.size === 0} onClick={apply}>Copiar {sel.size} {sel.size === 1 ? 'cosa' : 'cosas'}</button>
    </div>
  );
}

/** Planificar el trabajo de la semana de una persona con un toque por día. */
export function WorkPlannerSheet({ open, onClose, data, weekStart, meId }: { open: boolean; onClose: () => void; data: HouseData; weekStart: string; meId: string | null }) {
  return (
    <Sheet open={open} onClose={onClose} title="Trabajo de la semana">
      {open && <WorkPlanner data={data} weekStart={weekStart} meId={meId} onClose={onClose} />}
    </Sheet>
  );
}

function WorkPlanner({ data, weekStart, meId, onClose }: { data: HouseData; weekStart: string; meId: string | null; onClose: () => void }) {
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
        <p className="text-sm muted mt-4">No hay trabajos con horario en la biblioteca para {person?.name}. Créalos en Más → Biblioteca (categoría Trabajo), por ejemplo «Hospital mañana 06:00–16:00».</p>
      ) : person && (
        <ul className="flex flex-col gap-3 mt-4">
          {weekDates(weekStart).map((date) => {
            const cur = current(date);
            return (
              <li key={date}>
                <div className="text-sm font-bold mb-1 first-letter:uppercase">{S.weekdaysLong[weekday(date)]} {Number(date.slice(8))}</div>
                <div className="flex flex-wrap gap-1.5">
                  <button className="chip" aria-pressed={!cur} onClick={() => pick(date, null, person)}>Libre</button>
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
      <button className="btn btn-primary w-full mt-5" onClick={onClose}>Listo</button>
      <p className="text-xs muted mt-2">Las reuniones sueltas se añaden con el botón +.</p>
    </div>
  );
}
