import { useMemo, useState } from 'react';
import type { Absence, HouseData, Member } from '../core/model';
import { coverageBetween, type Coverage } from '../core/absence';
import { uid } from '../core/ids';
import { addDays, fmt, startOfWeek } from '../core/time';
import { dayLabel, shortDate, t, t as tx } from '../i18n';
import { upsert } from '../store';
import { Avatar, Field, Sheet } from './controls';
import { useMembers, useUi } from './ctx';
import { Icon } from './icons';

/** «Marcar ausencia»: quién, desde, hasta. Al guardar, avisa de lo que queda sin cubrir. */
export function AbsenceSheet({ open, onClose, data, today, memberId }: { open: boolean; onClose: () => void; data: HouseData; today: string; memberId?: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={t('Ausencias')}>
      {open && <AbsenceForm data={data} today={today} initial={memberId} onClose={onClose} />}
    </Sheet>
  );
}

function AbsenceForm({ data, today, initial, onClose }: { data: HouseData; today: string; initial?: string; onClose: () => void }) {
  const ui = useUi();
  const { sorted, byId } = useMembers(data);
  const [who, setWho] = useState<string | undefined>(initial);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<{ m: Member; a: Absence } | null>(null);
  const m = who ? byId.get(who) : undefined;
  const sunday = addDays(startOfWeek(today), 6);
  const quick: [string, string, string][] = [
    ['Hoy', today, today],
    [tx('Mañana'), addDays(today, 1), addDays(today, 1)],
    [tx('Lo que queda de semana'), today, sunday],
    [tx('La semana que viene'), addDays(startOfWeek(today), 7), addDays(startOfWeek(today), 13)],
  ];

  if (saved) return <Result data={data} today={today} m={saved.m} a={saved.a} onClose={onClose} openOrganizer={ui.openOrganizer} />;

  const save = () => {
    if (!m) return;
    const a: Absence = { id: uid('aus'), from, to: to >= from ? to : from, note: note.trim() || undefined };
    const next = { ...m, absences: [...(m.absences ?? []), a].sort((x, y) => x.from.localeCompare(y.from)) };
    upsert<Member>('members', next);
    setSaved({ m: next, a });
  };

  // Las que siguen vigentes (hoy o más adelante), para poder quitarlas.
  const current = sorted.flatMap((x) => (x.absences ?? []).filter((a) => a.to >= today).map((a) => ({ m: x, a })));
  const remove = (x: Member, a: Absence) => {
    const fresh = data.members.find((y) => y.id === x.id) ?? x;
    upsert<Member>('members', { ...fresh, absences: (fresh.absences ?? []).filter((y) => y.id !== a.id) });
  };

  return (
    <div className="flex flex-col gap-4">
      {current.length > 0 && (
        <Field label={t('Ausencias marcadas')}>
          <ul className="flex flex-col gap-1.5">
            {current.map(({ m: x, a }) => (
              <li key={a.id} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: 'var(--bg-deep)' }}>
                <Avatar member={x} size={24} />
                <span className="text-sm flex-1"><b>{x.name}</b> · {a.from === a.to ? shortDate(a.from) : `del ${shortDate(a.from)} al ${shortDate(a.to)}`}{a.note ? ` · ${a.note}` : ''}</span>
                <button type="button" className="btn btn-ghost !min-h-8 !px-3 text-sm" onClick={() => remove(x, a)}>{t('Quitar')}</button>
              </li>
            ))}
          </ul>
        </Field>
      )}
      <p className="text-sm font-semibold -mb-2">{t('Marcar una nueva')}</p>
      <Field label={t('¿Quién?')}>
        <div className="flex flex-wrap gap-2">
          {sorted.map((x) => (
            <button key={x.id} type="button" className="chip !pl-1 !pr-3" aria-pressed={who === x.id} onClick={() => setWho(x.id)}
              style={who === x.id ? { background: x.color, borderColor: x.color, color: '#fff' } : undefined}>
              <Avatar member={x} size={26} /> {x.name}
            </button>
          ))}
        </div>
      </Field>
      <div className="flex gap-1.5 flex-wrap">
        {quick.map(([l, f, t]) => <button key={l} type="button" className="chip text-sm" aria-pressed={from === f && to === t} onClick={() => { setFrom(f); setTo(t); }}>{l}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Desde')}><input id="abs-from" type="date" className="field" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></Field>
        <Field label={t('Hasta')}><input id="abs-to" type="date" className="field" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Field label={t('Motivo (opcional)')}>
        <input id="abs-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder={m?.kind === 'pet' ? tx('Residencia, veterinario…') : tx('Viaje, trabajo fuera, enfermo…')} />
      </Field>
      <button className="btn btn-primary" disabled={!m || !from} onClick={save}>{t('Guardar ausencia')}</button>
    </div>
  );
}

function Result({ data, today, m, a, onClose, openOrganizer }: {
  data: HouseData; today: string; m: Member; a: Absence; onClose: () => void; openOrganizer: (msg?: string, weekStart?: string, label?: string) => void;
}) {
  const ui = useUi();
  const { byId } = useMembers(data);
  // Se calcula con la ausencia ya guardada.
  const withAbsence = useMemo(() => ({ ...data, members: data.members.map((x) => (x.id === m.id ? m : x)) }), [data, m]);
  const cov: Coverage = useMemo(() => coverageBetween(withAbsence, a.from, a.to, today), [withAbsence, a, today]);
  const range = a.from === a.to ? `el ${dayLabel(a.from)}` : `del ${shortDate(a.from)} al ${shortDate(a.to)}`;
  const thisWeek = startOfWeek(a.from) === startOfWeek(today) && a.to <= addDays(startOfWeek(today), 6);
  const when = thisWeek ? tx('Esta semana') : a.from === a.to ? `El ${dayLabel(a.from)}` : `Del ${shortDate(a.from)} al ${shortDate(a.to)}`;
  const groups = [...new Set(cov.uncovered.map((b) => b.memberId))].map((id) => ({ who: byId.get(id), blocks: cov.uncovered.filter((b) => b.memberId === id) }));

  const ask = () => {
    const lines = cov.uncovered.slice(0, 40).map((b) =>
      `- ${byId.get(b.memberId)?.name} · «${b.title}» el ${b.date} de ${fmt(b.start)} a ${fmt(b.end)} (${b.sourceType === 'routine' ? `rutina id ${b.sourceId}` : `cita id ${b.sourceId}`})`);
    openOrganizer(
      `${m.name} estará fuera ${range}${a.note ? ` (${a.note})` : ''}. Se han quedado sin cubrir estas cosas que necesitan a un adulto:\n${lines.join('\n')}\n\n` +
      ('Repártelas entre los adultos que estén libres. Para cada rutina propón un cambio SOLO de ese día: kind "routine", changeId = id de la rutina, memberId = el peque o la mascota, date = ese día, withId = el adulto que va, y start/end (la misma hora si ese adulto está libre, o una hora cercana en la que lo esté). ') +
      ('Si alguien trabaja en casa y podría hacer una pausa corta, sugiérele marcar ese trabajo como «interrumpible». No asignes a nadie que esté fuera.'),
      startOfWeek(a.from),
      tx('Reparte lo que queda sin cubrir mientras {name} está fuera ({length})', { name: m.name, length: cov.uncovered.length }),
    );
    onClose();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="panel p-3 flex items-center gap-3">
        <Avatar member={m} size={36} />
        <span><b>{m.name}</b> {t('fuera ')}{range}{a.note ? ` · ${a.note}` : ''}</span>
      </div>
      {cov.uncovered.length === 0 ? (
        <div className="rounded-[1.4rem] p-4" style={{ background: 'var(--brand-soft)' }}>
          <p className="display text-lg font-bold">{t('✅ Todo cubierto')}</p>
          <p className="text-sm mt-1">{t('La app ha repartido lo que hacía ')}{m.name}{t(' entre quien está libre.')}{cov.pauses.length ? tx(' {length} {v1} en pausas de un trabajo interrumpible.', { length: cov.pauses.length, v1: cov.pauses.length === 1 ? 'rato va' : 'ratos van' }) : ''}</p>
        </div>
      ) : (
        <div className="rounded-[1.4rem] p-4" style={{ background: 'var(--sun-soft)', boxShadow: 'inset 0 0 0 2px var(--sun)' }}>
          {groups.map((g) => (
            <p key={g.who?.id} className="display text-lg font-bold leading-snug">
              {when} {g.blocks.length === 1 ? 'queda 1 cosa' : `quedan ${g.blocks.length} ${g.blocks.every((b) => b.sourceType === 'routine') ? 'rutinas' : 'cosas'}`}{t(' de ')}{g.who?.name} sin cubrir
            </p>
          ))}
          <ul className="text-sm mt-2 flex flex-col gap-0.5">
            {cov.uncovered.slice(0, 6).map((b) => <li key={b.id}>{b.icon} {b.title} · <span className="first-letter:uppercase">{dayLabel(b.date)}</span> <span className="mono">{fmt(b.start)}</span></li>)}
            {cov.uncovered.length > 6 && <li className="muted">y {cov.uncovered.length - 6}{t(' más')}</li>}
          </ul>
          <button className="btn btn-primary w-full mt-3" onClick={ask}><Icon name="chat" size={18} /> {t('¿Las reparto?')}</button>
          <p className="text-xs mt-2">{t('El organizador te propone quién va a cada una y tú confirmas. Si alguien trabaja en casa, marca su trabajo como «interrumpible» y la app meterá los paseos cortos en pausas.')}</p>
        </div>
      )}
      {cov.unplaced.length > 0 && <p className="text-sm muted">{t('Además, ')}{cov.unplaced.length} {cov.unplaced.length === 1 ? tx('tarea no cabe') : tx('tareas no caben')}{t(' esos días: las verás en «Para recolocar».')}</p>}
      <div className="flex gap-2">
        <button className="btn btn-ghost flex-1" onClick={() => { ui.goto('agenda', a.from); onClose(); }}>{t('Ver en la agenda')}</button>
        <button className="btn btn-ghost flex-1" onClick={onClose}>{t('Cerrar')}</button>
      </div>
    </div>
  );
}
