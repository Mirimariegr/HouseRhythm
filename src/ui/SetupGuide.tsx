import { useState } from 'react';
import type { Chore, ChoreOwner, HouseData, Member, WeekPlan } from '../core/model';
import { CHORE_IDEAS } from '../core/chores';
import { uid } from '../core/ids';
import { S, t } from '../i18n';
import { upsert } from '../store';
import { Segmented, Sheet } from './controls';
import { useUi } from './ctx';
import { people } from './ChoresView';
import { SemanaTipo } from './SemanaTipo';
import { celebrate } from './Celebrate';

const KEY = 'houserhythm:setup';
export const setupPending = () => { try { return localStorage.getItem(KEY) === 'pending'; } catch { return false; } };
export const markSetup = (v: 'pending' | 'done') => { try { localStorage.setItem(KEY, v); } catch { /* sin almacenamiento */ } };

/** Las más habituales vienen marcadas: se quitan con un toque. */
const PRESELECTED = new Set([0, 1, 2, 4, 5, 7]);

/**
 * Puesta en marcha en 3 pasos, todo a toques (nada de escribir ni chatear):
 * 1. Tareas de casa. 2. Semana tipo. 3. Cuándo organizáis la semana.
 */
export function SetupGuide({ open, onClose, data, today, meId }: {
  open: boolean; onClose: () => void; data: HouseData; plan?: WeekPlan; today: string; nowMin?: number; meId: string | null;
}) {
  const finish = () => { markSetup('done'); onClose(); };
  return (
    <Sheet open={open} onClose={finish} title={t('Vamos a montar vuestra casa')} wide>
      {open && <Guide finish={finish} data={data} today={today} meId={meId} />}
    </Sheet>
  );
}

function Guide({ finish, data, today, meId }: { finish: () => void; data: HouseData; today: string; meId: string | null }) {
  const ui = useUi();
  const fam = people(data);
  const me = data.members.find((m) => m.id === meId);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<Set<number>>(() => new Set((data.chores ?? []).length ? [] : PRESELECTED));
  const [owner, setOwner] = useState<ChoreOwner>(fam.length > 1 ? 'rotate' : 'fixed');
  const [day, setDay] = useState(me?.planDay ?? 0);
  const [time, setTime] = useState(me?.planTime ?? '19:00');
  const missing = data.missing?.includes('chores');
  const STEPS = [t('Tareas de casa'), t('Semana tipo'), t('Organizar la semana')];

  const addChores = () => {
    [...picked].sort((a, b) => a - b).forEach((k, n) => {
      const idea = CHORE_IDEAS[k];
      const assignee = owner === 'fixed' ? meId ?? undefined : owner === 'rotate' ? fam[n % Math.max(1, fam.length)]?.id : undefined;
      upsert<Chore>('chores', {
        id: uid('ch'), householdId: data.household.id, title: idea.title, icon: idea.icon, freq: idea.freq, effort: idea.effort,
        owner, assigneeId: assignee, startDate: today, history: [], ...(idea.shopping ? { shopping: true, items: [] } : {}),
      });
    });
    setPicked(new Set());
    setI(1);
  };
  const done = () => {
    if (me) upsert<Member>('members', { ...me, planDay: day, planTime: time, weeklyReminder: true });
    celebrate({ title: t('¡Casa lista!'), sub: t('Empieza por «Toca hoy» en Casa.'), big: true });
    finish();
    ui.goto('casa');
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex gap-1.5">
          {STEPS.map((s, k) => <span key={s} className="h-1.5 flex-1 rounded-full" style={{ background: k <= i ? 'var(--brand)' : 'var(--line)' }} />)}
        </div>
        <div className="eyebrow mt-2">{t('Paso {n} de {m}', { n: i + 1, m: STEPS.length })} · {STEPS[i]}</div>
      </div>

      {i === 0 && (
        <>
          <Intro emoji="🏠" title={t('¿Qué tareas hay en casa?')} text={t('Marca las que hacéis. Luego podrás cambiar cada cuánto toca cada una.')} />
          {missing ? (
            <p className="rounded-xl p-3 text-sm warn-bg">{t('Primero hay que preparar la base de datos: en la pestaña Casa verás el botón «Copiar el código». Puedes seguir y hacerlo después.')}</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {CHORE_IDEAS.map((c, k) => (
                  <button key={c.title} className="chip" aria-pressed={picked.has(k)} onClick={() => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })}>{c.icon} {c.title}</button>
                ))}
              </div>
              {fam.length > 1 && (
                <div>
                  <div className="text-sm font-bold mb-1">{t('¿Cómo os las repartís?')}</div>
                  <Segmented value={owner} onChange={setOwner} options={[
                    { value: 'rotate', label: t('Por turnos') },
                    { value: 'sunday', label: t('El domingo') },
                    { value: 'fixed', label: t('Las hago yo') },
                  ]} />
                </div>
              )}
            </>
          )}
        </>
      )}

      {i === 1 && (
        <>
          <Intro emoji="🗓️" title={t('Vuestra semana tipo')} text={t('Lo fijo de cada semana: trabajo, cole, gimnasio, paseos. Toca un botón, elige días y horas. Si ahora no te apetece, sáltalo.')} />
          <SemanaTipo data={data} />
        </>
      )}

      {i === 2 && (
        <>
          <Intro emoji="🔔" title={t('¿Cuándo organizáis la semana?')} text={t('Una vez a la semana te aviso para organizarla en 5 minutos: reparto de casa y un vistazo a la agenda.')} />
          <div className="flex gap-1 flex-wrap">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => <button key={d} className="chip" aria-pressed={day === d} onClick={() => setDay(d)}>{S.weekdaysLong[d]}</button>)}
          </div>
          <label className="flex items-center gap-2 font-semibold">{t('A las')}
            <input type="time" className="field !w-36" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} />
          </label>
          <p className="text-sm muted">{t('Para que te lleguen los avisos al móvil, actívalos en Ajustes → Avisos.')}</p>
        </>
      )}

      <div className="flex gap-2 pt-2 border-t line">
        {i > 0 && <button className="btn btn-ghost" onClick={() => setI(i - 1)}>{t('Atrás')}</button>}
        {i === 0 && <button className="btn btn-primary flex-1" onClick={() => (picked.size && !missing ? addChores() : setI(1))}>{picked.size && !missing ? t('Añadir {n} tareas y seguir', { n: picked.size }) : t('Siguiente')}</button>}
        {i === 1 && <button className="btn btn-primary flex-1" onClick={() => setI(2)}>{t('Siguiente')}</button>}
        {i === 2 && <button className="btn btn-primary flex-1" onClick={done}>{t('¡Listo!')}</button>}
      </div>
      {i < 2 && <button className="text-sm underline muted -mt-2" onClick={finish}>{t('Terminar más tarde')}</button>}
    </div>
  );
}

function Intro({ emoji, title, text }: { emoji: string; title: string; text: string }) {
  return (
    <div className="rounded-[1.4rem] p-4" style={{ background: 'var(--brand-soft)' }}>
      <div className="text-3xl mb-1">{emoji}</div>
      <p className="display text-lg font-bold leading-snug">{title}</p>
      <p className="text-sm mt-1">{text}</p>
    </div>
  );
}
