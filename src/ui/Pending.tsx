import { useState } from 'react';
import type { HouseData, Task } from '../core/model';
import { awaitingAccount, confirmTask, declineTask } from '../core/pending';
import { defaultIcon } from '../core/library';
import { shortDate, t as tx } from '../i18n';
import { upsert } from '../store';
import { Avatar, Sheet } from './controls';
import { Icon } from './icons';

const when = (t: Task) => (t.date ? shortDate(t.date) : t.weekOf ? tx('semana del {v0}', { v0: shortDate(t.weekOf) }) : tx('cuando haya hueco'));

/** Para quien acaba de entrar: «Te han asignado estas tareas mientras no estabas». */
export function PendingForMe({ data, meId }: { data: HouseData; meId: string }) {
  const [open, setOpen] = useState(false);
  const mine = data.tasks.filter((t) => t.pendingFor === meId && !t.done);
  if (mine.length === 0) return null;
  const by = (t: Task) => data.members.find((m) => m.id === t.createdBy)?.name;
  return (
    <>
      <button className="rounded-[1.4rem] p-4 text-left flex items-center gap-3" style={{ background: 'var(--sun-soft)', boxShadow: 'inset 0 0 0 2px var(--sun)' }} onClick={() => setOpen(true)}>
        <span className="text-2xl">📬</span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold">{tx('Te han asignado ')}{mine.length} {mine.length === 1 ? 'tarea' : 'tareas'}</span>
          <span className="block text-sm">{tx('Mientras no tenías cuenta. Dinos si te van bien.')}</span>
        </span>
        <Icon name="right" size={18} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={tx('¿Te van bien?')}>
        <p className="text-sm muted mb-3">{tx('Si no puedes, la tarea vuelve a «Sin asignar» y otra persona la puede coger.')}</p>
        <ul className="flex flex-col gap-2">
          {mine.map((t) => (
            <li key={t.id} className="card p-3">
              <div className="font-semibold">{t.icon ?? defaultIcon(t.title, 'task')} {t.title}</div>
              <div className="text-xs muted mb-2">{t.durationMin}{tx(' min · ')}{when(t)}{by(t) ? ` · te la dio ${by(t)}` : ''}</div>
              <div className="flex gap-2">
                <button className="btn btn-primary flex-1 !min-h-10" onClick={() => upsert<Task>('tasks', confirmTask(t))}>{tx('Me va bien')}</button>
                <button className="btn btn-ghost flex-1 !min-h-10" onClick={() => upsert<Task>('tasks', declineTask(t, meId))}>{tx('No puedo')}</button>
              </div>
            </li>
          ))}
        </ul>
        {mine.length > 1 && <button className="btn btn-soft w-full mt-3" onClick={() => { mine.forEach((t) => upsert<Task>('tasks', confirmTask(t))); setOpen(false); }}>{tx('Me van bien todas')}</button>}
      </Sheet>
    </>
  );
}

/** Para quien invita: tareas que esperan a que el otro adulto entre y las confirme. */
export function WaitingForOthers({ data }: { data: HouseData }) {
  const waiting = data.tasks.filter((t) => t.pendingFor && !t.done && awaitingAccount(data.members.find((m) => m.id === t.pendingFor)));
  if (waiting.length === 0) return null;
  const groups = [...new Set(waiting.map((t) => t.pendingFor!))].map((id) => ({ m: data.members.find((x) => x.id === id)!, tasks: waiting.filter((t) => t.pendingFor === id) }));
  return (
    <section>
      <div className="flex items-baseline justify-between mb-1">
        <h3 className="text-lg font-bold">{tx('Pendientes de confirmar')}</h3>
        <span className="text-sm muted">{waiting.length}</span>
      </div>
      {groups.map(({ m, tasks }) => (
        <div key={m.id} className="mb-2">
          <p className="text-sm muted mb-2 flex items-center gap-2"><Avatar member={m} size={22} /> {m.name}{tx(' aún no ha entrado con su cuenta. Cuando entre, le preguntaremos si le van bien.')}</p>
          <ul className="card divide-y line">
            {tasks.map((t) => (
              <li key={t.id} className="p-3 line">
                <span className="font-medium">{t.icon ?? defaultIcon(t.title, 'task')} {t.title}</span>
                <span className="block text-xs muted">{t.durationMin}{tx(' min · ')}{when(t)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Texto corto para listas: «pendiente de que Cristian confirme». */
export function pendingLabel(data: HouseData, taskId: string): string | undefined {
  const t = data.tasks.find((x) => x.id === taskId);
  const m = t?.pendingFor ? data.members.find((x) => x.id === t.pendingFor) : undefined;
  return m && awaitingAccount(m) ? tx('pendiente de que confirme') : undefined;
}
