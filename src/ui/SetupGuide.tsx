import { useState } from 'react';
import type { Chore, ChoreOwner, HouseData, Member, WeekPlan } from '../core/model';
import { CHORE_IDEAS } from '../core/chores';
import { uid } from '../core/ids';
import { S, t } from '../i18n';
import { showToast, upsert } from '../store';
import { Sheet } from './controls';
import { useUi } from './ctx';
import { people } from './ChoresView';
import { SemanaTipo } from './SemanaTipo';
import { celebrate } from './Celebrate';

const KEY = 'houserhythm:setup';
export const setupPending = () => { try { return localStorage.getItem(KEY) === 'pending'; } catch { return false; } };
/** A medias: se dejó para luego. No se abre sola, pero Más y Ajustes ofrecen «Seguir configurando». */
export const setupUnfinished = () => { try { const v = localStorage.getItem(KEY); return v === 'pending' || v === 'later'; } catch { return false; } };
export const markSetup = (v: 'pending' | 'later' | 'done') => { try { localStorage.setItem(KEY, v); } catch { /* sin almacenamiento */ } };
const STEP_KEY = 'houserhythm:setup:step';
const savedStep = () => { try { return Math.min(2, Math.max(0, Number(localStorage.getItem(STEP_KEY)) || 0)); } catch { return 0; } };
const saveStep = (n: number) => { try { localStorage.setItem(STEP_KEY, String(n)); } catch { /* sin almacenamiento */ } };

/** Las más habituales vienen marcadas: se quitan con un toque. */
const PRESELECTED = new Set([0, 1, 2, 4, 5, 7]);

/**
 * Puesta en marcha en 3 pasos, todo a toques (nada de escribir ni chatear):
 * 1. Tareas de casa. 2. Semana tipo. 3. Cuándo organizáis la semana.
 */
export function SetupGuide({ open, onClose, data, today, meId }: {
  open: boolean; onClose: () => void; data: HouseData; plan?: WeekPlan; today: string; nowMin?: number; meId: string | null;
}) {
  /** Salir sin terminar: queda pendiente y se retoma donde lo dejaste (Ahora, Más o Ajustes). */
  const later = () => {
    markSetup('later');
    onClose();
    showToast(t('Lo dejamos aquí. Para seguir: Más → Configurar desde el inicio.'));
  };
  const finish = () => { markSetup('done'); saveStep(0); onClose(); };
  return (
    <Sheet open={open} onClose={later} title={t('Configurar desde el inicio')} wide>
      {open && <Guide finish={finish} later={later} data={data} today={today} meId={meId} />}
    </Sheet>
  );
}

function Guide({ finish, later, data, today, meId }: { finish: () => void; later: () => void; data: HouseData; today: string; meId: string | null }) {
  const ui = useUi();
  const fam = people(data);
  const me = data.members.find((m) => m.id === meId);
  const [i, setStep] = useState(savedStep);
  const setI = (n: number) => { setStep(n); saveStep(n); };
  // Las que ya tenéis salen marcadas con ✓ y no se vuelven a añadir.
  const have = (title: string) => (data.chores ?? []).some((c) => !c.archived && c.title.trim().toLowerCase() === title.trim().toLowerCase());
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
                {CHORE_IDEAS.map((c, k) => have(c.title) ? (
                  <span key={c.title} className="chip opacity-60">✓ {c.icon} {c.title}</span>
                ) : (
                  <button key={c.title} className="chip" aria-pressed={picked.has(k)} onClick={() => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })}>{c.icon} {c.title}</button>
                ))}
              </div>
              {fam.length > 1 && picked.size > 0 && (
                <div>
                  <div className="font-bold">{t('¿Quién hará estas tareas?')}</div>
                  <p className="text-sm muted mb-2">{t('Elige cómo empezar. Después lo puedes cambiar en cada tarea.')}</p>
                  <div className="flex flex-col gap-2" role="radiogroup">
                    {([
                      ['rotate', '🔄', t('Nos turnamos'), t('Cada vez que alguien hace una tarea, la próxima vez le toca a otra persona. Lo más justo sin tener que pensar.')],
                      ['sunday', '🗓️', t('Lo decidimos cada domingo'), t('El domingo la app os pregunta quién hace cada tarea esa semana. Si no os decidís, reparte ella equilibrando las estrellas.')],
                      ['fixed', '🙋', t('Las hago yo'), t('Todas para ti. Si luego quieres pasar alguna a otra persona, se cambia en la tarea.')],
                    ] as [ChoreOwner, string, string, string][]).map(([v, icon, label, hint]) => (
                      <button key={v} role="radio" aria-checked={owner === v} onClick={() => setOwner(v)}
                        className="rounded-2xl p-3 text-left flex gap-3 items-start border-2"
                        style={{ borderColor: owner === v ? 'var(--brand)' : 'var(--line)', background: owner === v ? 'var(--brand-soft)' : 'var(--card)' }}>
                        <span className="text-2xl leading-none mt-0.5">{icon}</span>
                        <span className="flex-1"><span className="block font-bold">{label}</span><span className="block text-sm muted">{hint}</span></span>
                        <span className="w-5 h-5 rounded-full border-2 mt-1 shrink-0 flex items-center justify-center" style={{ borderColor: owner === v ? 'var(--brand)' : 'var(--line)' }}>
                          {owner === v && <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--brand)' }} />}
                        </span>
                      </button>
                    ))}
                  </div>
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
      {i < 2 && <button className="text-sm underline muted -mt-2" onClick={later}>{t('Terminar más tarde')}</button>}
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
