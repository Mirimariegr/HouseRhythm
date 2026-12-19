import { useState } from 'react';
import type { HouseData } from '../core/model';
import { dueState, weekSummary } from '../core/chores';
import { addDays, startOfWeek, weekday } from '../core/time';
import { dayLabel, shortDate, t } from '../i18n';
import { Avatar, Sheet } from './controls';
import { useUi, useWeekPlan } from './ctx';
import { SplitList, people } from './ChoresView';
import { celebrate } from './Celebrate';
import { markReviewed } from './WeeklyReview';

/**
 * «Organizar la semana»: 3 pasos cortos y a toques, sin chat.
 * 1. Cómo ha ido (para celebrar). 2. Reparto de casa. 3. Un vistazo a la agenda: lo que pide atención.
 */
export function PlanWeekSheet({ open, onClose, data, today }: { open: boolean; onClose: () => void; data: HouseData; today: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={t('Organizar la semana')}>
      {open && <Steps data={data} today={today} onClose={onClose} />}
    </Sheet>
  );
}

function Steps({ data, today, onClose }: { data: HouseData; today: string; onClose: () => void }) {
  const ui = useUi();
  const wso = data.household.weekStartsOn ?? 1;
  const thisWeek = startOfWeek(today, wso);
  // El primer día de la semana se organiza esa misma semana; los demás, la siguiente.
  const target = today === thisWeek ? thisWeek : addDays(thisWeek, 7);
  const plan = useWeekPlan(data, target, today);
  const [i, setI] = useState(0);
  const byId = new Map(data.members.map((m) => [m.id, m]));
  const sumWeek = today === thisWeek ? addDays(thisWeek, -7) : thisWeek;
  const sum = weekSummary(data.chores ?? [], sumWeek);
  const conflicts = plan.days.filter((d) => d.hasConflict);
  const away = people(data).flatMap((m) => (m.absences ?? []).filter((a) => a.to >= target && a.from <= addDays(target, 6)).map((a) => ({ m, a })));
  const choresNext = (data.chores ?? []).filter((c) => !c.archived && (dueState(c, addDays(target, 6)).due ?? '9999') <= addDays(target, 6)).length;
  const STEPS = [t('Cómo ha ido'), t('Casa'), t('Agenda')];
  const finish = () => {
    markReviewed(today);
    celebrate({ title: t('¡Semana organizada!'), sub: t('Ahora, a vivirla. Sin agobios.'), big: true });
    onClose();
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex gap-1.5" aria-label={t('Paso {n} de {m}', { n: i + 1, m: STEPS.length })}>
          {STEPS.map((s, k) => <span key={s} className="h-1.5 flex-1 rounded-full" style={{ background: k <= i ? 'var(--brand)' : 'var(--line)' }} />)}
        </div>
        <div className="eyebrow mt-2">{t('Paso {n} de {m}', { n: i + 1, m: STEPS.length })} · {STEPS[i]}</div>
      </div>

      {i === 0 && (
        <div className="flex flex-col gap-3">
          <div className="rounded-[1.4rem] p-4" style={{ background: 'var(--brand-soft)' }}>
            <div className="text-3xl mb-1">{sum.total ? '🎉' : '🌱'}</div>
            <p className="display text-lg font-bold leading-snug">
              {sum.total ? t('Esta semana la casa ha hecho {n} tareas', { n: sum.total }) : t('Semana nueva, página en blanco')}
            </p>
            <p className="text-sm mt-1">{sum.total ? t('{n} ⭐ entre todos. ¡Bien hecho!', { n: sum.points }) : t('Lo que no salió, no pasa nada. Vamos a dejar la siguiente fácil.')}</p>
          </div>
          {sum.byMember.length > 0 && (
            <ul className="card divide-y line">
              {sum.byMember.map((x) => (
                <li key={x.id} className="flex items-center gap-3 p-3 line">
                  <Avatar member={byId.get(x.id)} size={30} />
                  <span className="flex-1 font-semibold">{byId.get(x.id)?.name ?? '—'}</span>
                  <span className="text-sm muted">{x.count} · {x.points} ⭐</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {i === 1 && (
        <div className="flex flex-col gap-3">
          <p className="text-sm">{t('Semana del {from} al {to}', { from: shortDate(target), to: shortDate(addDays(target, 6)) })} · {t('{n} tareas de casa tocan esa semana.', { n: choresNext })}</p>
          <SplitList weekStart={target} data={data} />
        </div>
      )}

      {i === 2 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm muted">{t('Solo lo que pide atención. Si todo está en verde, ya está.')}</p>
          <Check ok={!conflicts.length} label={conflicts.length ? t('{n} días con choques de horario', { n: conflicts.length }) : t('Sin choques de horario')}
            detail={conflicts.map((d) => dayLabel(d.date)).join(', ')} action={conflicts.length ? () => { onClose(); ui.goto('agenda', conflicts[0].date); } : undefined} actionLabel={t('Ver en la agenda')} />
          <Check ok={!plan.pendingTasks.length} label={plan.pendingTasks.length ? t('{n} tareas con hora sin asignar', { n: plan.pendingTasks.length }) : t('Todas las tareas con hora tienen a alguien')}
            detail={plan.pendingTasks.map((x) => x.title).join(', ')} action={plan.pendingTasks.length ? () => { onClose(); ui.goto('tasks'); } : undefined} actionLabel={t('Asignar')} />
          <Check ok={!plan.unplacedTasks.length} label={plan.unplacedTasks.length ? t('{n} tareas no caben', { n: plan.unplacedTasks.length }) : t('Todo cabe en la semana')}
            detail={plan.unplacedTasks.map((u) => u.task.title).join(', ')} action={plan.unplacedTasks.length ? () => { onClose(); ui.goto('tasks'); } : undefined} actionLabel={t('Recolocar')} />
          <Check ok label={away.length ? t('Fuera esa semana: {names}', { names: away.map((x) => x.m.name).join(', ') }) : t('Nadie está fuera')}
            detail={away.map((x) => `${x.m.name}: ${shortDate(x.a.from)}–${shortDate(x.a.to)}`).join(' · ')} />
          <button className="btn btn-ghost mt-1" onClick={() => { onClose(); ui.openOrganizer(t('Organicemos la semana del {d}. Revisa conflictos y ausencias, reparte lo que esté sin asignar y propón huecos para descansar.', { d: target }), target, t('Organizar la semana')); }}>
            💬 {t('Pedir ayuda al organizador')}
          </button>
        </div>
      )}

      <div className="flex gap-2 pt-2 border-t line">
        {i > 0 && <button className="btn btn-ghost" onClick={() => setI(i - 1)}>{t('Atrás')}</button>}
        {i < STEPS.length - 1
          ? <button className="btn btn-primary flex-1" onClick={() => setI(i + 1)}>{t('Siguiente: {s}', { s: STEPS[i + 1] })}</button>
          : <button className="btn btn-primary flex-1" onClick={finish}>{t('¡Listo!')}</button>}
      </div>
      {weekday(today) !== 0 && i === 0 && <p className="text-xs muted text-center -mt-2">{t('Puedes cambiar el día y la hora de este aviso en Ajustes → Avisos.')}</p>}
    </div>
  );
}

function Check({ ok, label, detail, action, actionLabel }: { ok: boolean; label: string; detail?: string; action?: () => void; actionLabel?: string }) {
  return (
    <div className="card p-3 flex items-start gap-3">
      <span className="text-xl">{ok ? '✅' : '⚠️'}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold">{label}</span>
        {detail && !ok && <span className="block text-xs muted mt-0.5 truncate">{detail}</span>}
        {detail && ok && <span className="block text-xs muted mt-0.5">{detail}</span>}
      </span>
      {action && <button className="btn btn-soft !min-h-9 text-sm shrink-0" onClick={action}>{actionLabel}</button>}
    </div>
  );
}
