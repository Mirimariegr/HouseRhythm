import { useState } from 'react';
import type { HouseData, WeekPlan } from '../core/model';
import { isUnassigned } from '../core/model';
import { awaitingAccount } from '../core/pending';
import { getState } from '../store';
import { Avatar, Sheet } from './controls';
import { useMembers, useUi } from './ctx';
import { InviteCard } from './FamilyView';
import { Icon } from './icons';
import { Organizer, type OrganizerStage } from './Organizer';
import { canDictate } from './Voice';

const KEY = 'houserhythm:setup';
export const setupPending = () => { try { return localStorage.getItem(KEY) === 'pending'; } catch { return false; } };
export const markSetup = (v: 'pending' | 'done') => { try { localStorage.setItem(KEY, v); } catch { /* sin almacenamiento */ } };

type Step = 'me' | 'tasks' | 'invite' | 'kids' | 'unassigned';
const STEPS: { id: Step; title: string }[] = [
  { id: 'me', title: 'Tu rutina' },
  { id: 'tasks', title: 'Tareas de casa' },
  { id: 'invite', title: 'Invitar adultos' },
  { id: 'kids', title: 'Peques y mascotas' },
  { id: 'unassigned', title: 'Sin asignar' },
];

/** Puesta en marcha guiada: el organizador pregunta paso a paso (por voz o escrito). */
export function SetupGuide({ open, onClose, data, plan, today, nowMin, meId }: {
  open: boolean; onClose: () => void; data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null;
}) {
  const [i, setI] = useState(0);
  const finish = () => { markSetup('done'); onClose(); };
  return (
    <Sheet open={open} onClose={finish} title="Vamos a montar vuestra semana" wide>
      {open && <Guide i={i} setI={setI} finish={finish} data={data} plan={plan} today={today} nowMin={nowMin} meId={meId} />}
    </Sheet>
  );
}

function Guide({ i, setI, finish, data, plan, today, nowMin, meId }: {
  i: number; setI: (n: number) => void; finish: () => void; data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null;
}) {
  const ui = useUi();
  const { sorted, byId } = useMembers(data);
  const step = STEPS[i].id;
  const me = meId ? byId.get(meId) : undefined;
  const adults = sorted.filter((m) => m.kind === 'person' && m.canCare && m.id !== meId);
  const dependants = sorted.filter((m) => m.kind === 'pet' || (m.kind === 'person' && !m.canCare));
  const unassigned = data.tasks.filter((t) => !t.done && isUnassigned(t));
  const voice = canDictate()
    ? 'Toca el micrófono 🎤 y cuéntamelo con tu voz, o escríbelo.'
    : 'Escríbelo o usa el micrófono del teclado 🎤 para dictarlo.';
  const list = (ms: typeof sorted) => ms.map((m) => `${m.name} (id ${m.id})`).join(', ');

  const stages: Record<Step, OrganizerStage | null> = {
    me: {
      preface: `PUESTA EN MARCHA · PASO 1 de 5: LA RUTINA DE ${me?.name ?? 'la persona'} (id ${meId}). La persona describe su semana habitual (trabajo, clases, gimnasio, reuniones fijas…). Propón SOLO sus horarios fijos: kind "commitment", memberId = "${meId}", repeatWeekly = true, weekdays con los días que diga, date = "${today}" y travelBefore/travelAfter si menciona desplazamiento. Si es algo de horas flexibles (p. ej. «8 horas a la semana cuando pueda»), no lo pongas como horario: dile que lo puede apuntar como objetivo semanal en Tareas. Si faltan horas, pregunta. Termina el reply diciendo que cuando lo tenga, pulse «Siguiente» para las tareas de casa.`,
      intro: <Intro emoji="🗓️" title={`${me ? `${me.name}, ¿` : '¿'}cómo es tu semana normal?`} text={`A qué hora trabajas, clases, gimnasio, reuniones fijas… ${voice}`} />,
      ideas: ['Trabajo de lunes a viernes de 9 a 17, tardo 20 minutos en ir', 'Gimnasio martes y jueves de 19 a 20', 'Clase de noruego los miércoles de 18 a 19:30'],
      placeholder: 'Trabajo de lunes a viernes de 9 a 17…',
    },
    tasks: {
      preface: `PUESTA EN MARCHA · PASO 2 de 5: TAREAS DE CASA. La persona cuenta qué tareas hay (limpiar, lavadoras, compra, cocinar, mascotas…). Propón cada una como kind "task" con durationMin y date null (esta semana) o el día que diga. Si la persona dice quién la hace, usa el id de ese miembro (adultos: ${list([...(me ? [me] : []), ...adults])}). Si NO dice quién, usa memberId = "unassigned" (quedará en «Sin asignar») y si dice «quien pueda» usa "auto". Para tareas de una mascota con persona concreta, memberId = la mascota y withId = la persona. Si se repite varias veces, propón un bloque por vez con su fecha. Recuerda en reply que lo que no tenga responsable irá a «Sin asignar» y que lo veremos en el último paso.`,
      intro: <Intro emoji="🧽" title="¿Qué tareas hay en casa?" text={`Limpiar, lavadoras, compra, cocinar, sacar a la perra… Si sabes quién lo hace, dilo; si no, se queda «sin asignar». ${voice}`} />,
      ideas: ['Limpiar el baño una vez a la semana, 30 minutos', 'Poner dos lavadoras, lo hago yo', 'Hacer la compra el sábado, 1 hora, quien pueda'],
      placeholder: 'Limpiar el baño, 30 min…',
    },
    invite: null,
    kids: dependants.length ? {
      preface: `PUESTA EN MARCHA · PASO 4 de 5: RUTINA DE LOS PEQUES Y LAS MASCOTAS (${list(dependants)}). La persona cuenta sus horarios (cole, extraescolares, comidas, paseos, baño, dormir…). Propón kind "routine" con memberId del peque o la mascota, start/end y weekdays (vacío = todos los días). Necesitan a un adulto: si dice quién va, withId = el id de ese adulto (${list([...(me ? [me] : []), ...adults])}); si no, withId = "auto". Si es un día concreto (médico, veterinario), usa kind "commitment" con date.`,
      intro: <Intro emoji="🧒" title="Ahora los peques y las mascotas" text={`${dependants.map((m) => m.name).join(', ')}: cole, extraescolares, paseos, comidas, baño, dormir… y quién les acompaña. ${voice}`} />,
      ideas: dependants.some((m) => m.kind === 'pet')
        ? [`Pasear a ${dependants.find((m) => m.kind === 'pet')!.name} a las 8, a las 14 y a las 20, 30 minutos`]
        : [`${dependants[0].name} va al cole de 9 a 14 de lunes a viernes, le lleva quien pueda`],
      placeholder: 'Cole de 9 a 14, natación los martes…',
    } : null,
    unassigned: {
      preface: `PUESTA EN MARCHA · PASO 5 de 5: SIN ASIGNAR. La persona puede: (a) crear tareas nuevas sin responsable (kind "task", memberId "unassigned") o para quien esté libre (memberId "auto"); (b) asignar tareas de "pending_tasks" a alguien (taskId + memberId del adulto). Si asignas a un adulto con has_account = false, dilo en reason: «quedará pendiente hasta que X entre y la confirme». Reparte de forma equilibrada si te lo pide.`,
      intro: null,
      ideas: ['Reparte las tareas sin asignar entre los dos', 'Añade «regar las plantas» sin asignar, 10 minutos', 'La compra para quien esté libre'],
      placeholder: 'Reparte las tareas sin asignar…',
    },
  };
  const stage = stages[step];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex gap-1.5" aria-label={`Paso ${i + 1} de ${STEPS.length}`}>
          {STEPS.map((s, k) => <span key={s.id} className="h-1.5 flex-1 rounded-full" style={{ background: k <= i ? 'var(--brand)' : 'var(--line)' }} />)}
        </div>
        <div className="eyebrow mt-2">Paso {i + 1} de {STEPS.length} · {STEPS[i].title}</div>
      </div>

      {step === 'invite' && (
        <div className="flex flex-col gap-3">
          <Intro emoji="👋" title="¿Invitamos al resto de adultos?" text="Cada adulto entra con su cuenta y ve su agenda en su móvil." />
          {adults.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {adults.map((m) => (
                <li key={m.id} className="card p-3 flex items-center gap-3">
                  <Avatar member={m} size={34} />
                  <span className="flex-1 font-semibold">{m.name}</span>
                  <span className="text-xs font-semibold" style={{ color: awaitingAccount(m) ? 'var(--warn)' : 'var(--brand)' }}>{awaitingAccount(m) ? 'Sin cuenta todavía' : 'Ya tiene cuenta'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <button className="panel p-3 text-left text-sm" onClick={() => ui.openMember()}>No hay más adultos en la familia. <u>Añadir uno</u></button>
          )}
          <InviteCard data={data} mode={getState().mode} />
          <div className="panel p-3 text-sm">
            <b>Mientras no entren:</b> puedes darles tareas igualmente. Saldrán como <b style={{ color: 'var(--warn)' }}>«pendiente de que confirme»</b> y, cuando entren, la app les preguntará si les van bien. Si dicen que no, vuelven a «Sin asignar».
          </div>
        </div>
      )}

      {step === 'kids' && !stage && (
        <Intro emoji="🧒" title="Peques y mascotas" text="En tu familia no hay peques ni mascotas. Si los hay, añádelos en Familia y vuelve a esta guía desde Ajustes." />
      )}

      {step === 'unassigned' && (
        <div className="flex flex-col gap-2">
          <Intro emoji="🤲" title="¿Qué es «Sin asignar»?" text="Tareas que hay que hacer pero que todavía no son de nadie. Así nada se olvida aunque no esté decidido quién lo hace." />
          <ul className="flex flex-col gap-1.5 text-sm">
            <li className="panel p-2.5"><b>Sin asignar</b> · queda en Tareas hasta que alguien la coja o la repartáis.</li>
            <li className="panel p-2.5"><b>Quien esté libre</b> · la app se la da a quien tenga hueco ese día.</li>
            <li className="panel p-2.5"><b>Para alguien</b> · ya tiene responsable (si aún no tiene cuenta, queda pendiente de que confirme).</li>
          </ul>
          <p className="text-sm font-semibold mt-1">
            {unassigned.length ? `Ahora tienes ${unassigned.length} ${unassigned.length === 1 ? 'tarea' : 'tareas'} sin asignar. ¿Quieres crear alguna más o asignar alguna?` : '¿Quieres crear alguna tarea sin asignar, o para quien esté libre?'}
          </p>
        </div>
      )}

      {stage && <Organizer key={step} data={data} plan={plan} today={today} nowMin={nowMin} meId={meId} stage={stage} />}

      {stage && getState().mode === 'local' && (
        <button className="btn btn-ghost" onClick={() => ui.openEntry({ kind: step === 'me' ? 'commitment' : step === 'kids' ? 'routine' : 'task' })}>
          <Icon name="plus" size={18} /> Añadir a mano
        </button>
      )}

      <div className="flex gap-2 pt-2 border-t line">
        {i > 0 && <button className="btn btn-ghost" onClick={() => setI(i - 1)}>Atrás</button>}
        {i < STEPS.length - 1
          ? <button className="btn btn-primary flex-1" onClick={() => setI(i + 1)}>Siguiente: {STEPS[i + 1].title}</button>
          : <button className="btn btn-primary flex-1" onClick={finish}>¡Listo!</button>}
      </div>
      {i < STEPS.length - 1 && <button className="text-sm underline muted -mt-2" onClick={finish}>Terminar más tarde</button>}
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
