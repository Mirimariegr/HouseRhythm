import { useState } from 'react';
import type { Commitment, HouseData, Member, Routine } from '../core/model';
import { uid } from '../core/ids';
import { isValidTime, toMin } from '../core/time';
import { S, t } from '../i18n';
import { upsert } from '../store';
import { Avatar, Field, Sheet, WeekdayPicker } from './controls';
import { useMembers, useUi } from './ctx';
import { Icon } from './icons';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const WORKDAYS = [1, 2, 3, 4, 5];

interface Quick { icon: string; title: string; start: string; end: string; days: number[]; forPets?: boolean; forKids?: boolean }
const QUICK: Quick[] = [
  { icon: '💼', title: t('Trabajo'), start: '09:00', end: '17:00', days: WORKDAYS },
  { icon: '🏫', title: t('Cole'), start: '09:00', end: '14:00', days: WORKDAYS, forKids: true },
  { icon: '🏋️', title: t('Gimnasio'), start: '19:00', end: '20:00', days: [2, 4] },
  { icon: '📚', title: t('Clase'), start: '18:00', end: '19:30', days: [3] },
  { icon: '🐕', title: t('Paseo'), start: '08:00', end: '08:30', days: [], forPets: true },
  { icon: '🍽️', title: t('Comida'), start: '08:00', end: '08:15', days: [], forPets: true },
];

interface Item { id: string; kind: 'commitment' | 'routine'; icon?: string; title: string; start: string; end: string; days: number[]; who?: string }

/** «Semana tipo»: lo que se repite cada semana a la misma hora, por persona, con los días a la vista. */
export function SemanaTipo({ data }: { data: HouseData }) {
  const ui = useUi();
  const { sorted, byId } = useMembers(data);
  const [only, setOnly] = useState<string | 'all'>('all');
  const [quick, setQuick] = useState<{ m: Member; q?: Quick } | null>(null);
  const shown = sorted.filter((m) => !m.inactive && (only === 'all' || m.id === only));

  const itemsOf = (m: Member): Item[] => [
    ...data.commitments.filter((c) => c.memberId === m.id && c.repeatWeekly).map((c) => ({ id: c.id, kind: 'commitment' as const, icon: c.icon, title: c.title, start: c.start, end: c.end, days: c.weekdays?.length ? c.weekdays : [new Date(`${c.date}T12:00:00Z`).getUTCDay()], who: c.caregiverId })),
    ...data.routines.filter((r) => r.memberId === m.id).map((r) => ({ id: r.id, kind: 'routine' as const, icon: r.icon, title: r.title, start: r.start, end: r.end, days: r.weekdays.length ? r.weekdays : ORDER, who: r.preferredCaregiverId })),
  ].sort((a, b) => a.start.localeCompare(b.start));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm muted">{t('Lo que se repite cada semana a la misma hora (trabajo, cole, paseos). Sale solo en la Agenda; si un día cambia, se cambia ese día desde la Agenda.')}</p>
      {sorted.length > 1 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
          <button className="chip" aria-pressed={only === 'all'} onClick={() => setOnly('all')}>{t('Todos')}</button>
          {sorted.filter((m) => !m.inactive).map((m) => <button key={m.id} className="chip !pl-1" aria-pressed={only === m.id} onClick={() => setOnly(m.id)}><Avatar member={m} size={24} /> {m.name}</button>)}
        </div>
      )}
      {shown.map((m) => {
        const items = itemsOf(m);
        const ideas = QUICK.filter((q) => (m.kind === 'pet' ? q.forPets : !q.forPets && (q.forKids ? !m.canCare : true)));
        return (
          <section key={m.id} className="card p-3">
            <h3 className="flex items-center gap-2 font-extrabold mb-2"><Avatar member={m} size={28} /> {m.name}</h3>
            {items.length === 0 ? (
              <p className="text-sm muted mb-2">{t('Nada fijo todavía.')}</p>
            ) : (
              <ul className="flex flex-col divide-y line mb-2">
                {items.map((it) => (
                  <li key={it.id}>
                    <button className="w-full flex items-center gap-3 py-2.5 text-left line" onClick={() => ui.openEntry({ kind: it.kind, editId: it.id })}>
                      <span className="blob w-10 h-10 text-xl" style={{ background: 'var(--bg-deep)' }}>{it.icon ?? '📌'}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold truncate">{it.title}</span>
                        <span className="block text-xs muted mono">{it.start}–{it.end}{it.who && byId.get(it.who) ? ` · ${S.withX(byId.get(it.who)!.name)}` : ''}</span>
                      </span>
                      <span className="flex gap-0.5 shrink-0" aria-label={ORDER.filter((d) => it.days.includes(d)).map((d) => S.weekdaysLong[d]).join(', ')}>
                        {ORDER.map((d) => (
                          <span key={d} className="w-[18px] h-[22px] rounded-md text-[10px] font-extrabold flex items-center justify-center"
                            style={it.days.includes(d) ? { background: m.color, color: '#fff' } : { background: 'var(--bg-deep)', color: 'var(--muted)' }}>{S.weekdaysShort[d]}</span>
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-1.5">
              {ideas.map((q) => <button key={q.title} className="chip !min-h-9 text-sm" onClick={() => setQuick({ m, q })}>+ {q.icon} {q.title}</button>)}
              <button className="chip !min-h-9 text-sm" onClick={() => setQuick({ m })}>+ {t('Otro')}</button>
            </div>
          </section>
        );
      })}
      <QuickFixed req={quick} data={data} onClose={() => setQuick(null)} />
    </div>
  );
}

/** Añadir algo fijo en 3 toques: qué, qué días y de qué hora a qué hora. */
export function QuickFixed({ req, data, onClose }: { req: { m: Member; q?: Quick } | null; data: HouseData; onClose: () => void }) {
  const [d, setD] = useState({ icon: '📌', title: '', start: '09:00', end: '10:00', days: WORKDAYS, who: '' as string });
  const [key, setKey] = useState<string | null>(null);
  const k = req ? `${req.m.id}:${req.q?.title ?? ''}` : null;
  if (k !== key) {
    setKey(k);
    if (req) setD({ icon: req.q?.icon ?? '📌', title: req.q?.title ?? '', start: req.q?.start ?? '09:00', end: req.q?.end ?? '10:00', days: req.q?.days ?? WORKDAYS, who: '' });
  }
  if (!req) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const m = req.m;
  const needsCare = m.kind === 'pet' || !m.canCare;
  const adults = data.members.filter((x) => x.kind === 'person' && x.canCare && !x.inactive);
  const ok = d.title.trim() && isValidTime(d.start) && isValidTime(d.end) && toMin(d.end) > toMin(d.start);
  const save = () => {
    const base = { householdId: data.household.id, memberId: m.id, title: d.title.trim(), icon: d.icon, start: d.start, end: d.end };
    if (needsCare) {
      upsert<Routine>('routines', { ...base, id: uid('r'), weekdays: d.days.length === 7 ? [] : d.days, needsCare: true, ...(d.who ? { preferredCaregiverId: d.who, caregiverFixed: true } : {}) });
    } else {
      const today = new Date().toISOString().slice(0, 10);
      upsert<Commitment>('commitments', { ...base, id: uid('c'), date: today, repeatWeekly: true, weekdays: d.days, travelBefore: 0, travelAfter: 0 });
    }
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={t('Fijo para {name}', { name: m.name })}>
      <Field label={t('¿Qué es?')}>
        <div className="flex gap-2">
          <span className="blob w-12 h-12 text-2xl" style={{ background: 'var(--bg-deep)' }}>{d.icon}</span>
          <input className="field flex-1 !min-h-12 font-semibold" value={d.title} placeholder={t('Trabajo')} autoFocus={!req.q} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </div>
      </Field>
      <Field label={t('¿Qué días?')} hint={needsCare ? t('Sin días marcados = todos los días.') : undefined}>
        <WeekdayPicker value={d.days} onChange={(days) => setD({ ...d, days })} />
        <div className="flex gap-1.5 mt-2">
          <button type="button" className="chip !min-h-8 text-xs" onClick={() => setD({ ...d, days: WORKDAYS })}>{t('Lunes a viernes')}</button>
          <button type="button" className="chip !min-h-8 text-xs" onClick={() => setD({ ...d, days: ORDER })}>{t('Todos los días')}</button>
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('Desde')}><input type="time" className="field" value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} /></Field>
        <Field label={t('Hasta')}><input type="time" className="field" value={d.end} onChange={(e) => setD({ ...d, end: e.target.value })} /></Field>
      </div>
      {needsCare && adults.length > 0 && (
        <Field label={t('¿Quién va con {name}?', { name: m.name })}>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!d.who} onClick={() => setD({ ...d, who: '' })}>{t('Quien esté libre')}</button>
            {adults.map((a) => <button type="button" key={a.id} className="chip !pl-1" aria-pressed={d.who === a.id} onClick={() => setD({ ...d, who: a.id })}><Avatar member={a} size={24} /> {a.name}</button>)}
          </div>
        </Field>
      )}
      <button className="btn btn-primary w-full mt-2" disabled={!ok} onClick={save}><Icon name="check" size={18} /> {t('Añadir a la semana tipo')}</button>
      {!ok && d.title.trim() && <p className="text-xs conflict mt-2 text-center">{t('Revisa las horas: «hasta» tiene que ser después de «desde».')}</p>}
    </Sheet>
  );
}
