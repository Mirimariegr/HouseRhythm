import type { HouseData, ScheduledBlock, WeekPlan } from '../core/model';
import { fmt } from '../core/time';
import { S } from '../i18n';
import { setMe } from '../store';
import { Avatar } from './controls';
import { BlockRow } from './BlockRow';
import { useMembers, useUi } from './ctx';
import { toggleTaskDone } from './doneToggle';

/** Pantalla de inicio pensada para TDAH: qué toca ahora, qué viene después y nada más. */
export function NowView({ data, plan, today, nowMin, meId }: { data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null }) {
  const ui = useUi();
  const { byId, people } = useMembers(data);
  const me = meId ? byId.get(meId) : undefined;
  const day = plan.days.find((d) => d.date === today);

  if (people.length === 0) {
    return (
      <div className="card p-6 text-center">
        <div className="text-4xl mb-2">👋</div>
        <p className="font-semibold mb-1">Empieza creando a tu familia</p>
        <p className="text-sm muted mb-4">Personas y mascotas, con su nombre, su foto y su color.</p>
        <button className="btn btn-primary" onClick={() => ui.goto('family')}>Ir a Familia</button>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="card p-5">
        <p className="font-bold mb-3">{S.whoAreYou}</p>
        <div className="flex flex-col gap-2">
          {people.map((p) => (
            <button key={p.id} className="btn btn-ghost flex items-center gap-3 !justify-start" onClick={() => setMe(p.id)}>
              <Avatar member={p} size={36} /> {p.name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (!day) {
    return <div className="card p-6 text-center muted">Hoy no está en la semana que estás viendo. <button className="underline" onClick={() => ui.goto('agenda', today)}>Ir a hoy</button></div>;
  }

  const mine = day.blocks.filter((b) => b.memberId === me.id || b.caregiverId === me.id);
  const rank = (b: ScheduledBlock) => (b.caregiverId === me.id ? 0 : b.level === 'fixed' ? 1 : b.level === 'travel' ? 2 : 3);
  const current = mine.filter((b) => b.start <= nowMin && nowMin < b.end && !b.done).sort((a, b) => rank(a) - rank(b))[0];
  const upcoming = mine.filter((b) => b.start > nowMin && !b.done);
  const next = upcoming[0];
  const conflicts = day.blocks.filter((b) => b.severity === 'conflict' && b.end > nowMin);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Avatar member={me} size={44} />
        <div className="min-w-0">
          <div className="text-sm muted">Hola,</div>
          <div className="text-xl font-bold leading-tight">{me.name}</div>
        </div>
        <div className="ml-auto text-3xl font-bold tabular-nums">{fmt(nowMin)}</div>
      </div>

      {conflicts.length > 0 && (
        <section className="card conflict-bg p-4" style={{ borderColor: 'var(--conflict)' }}>
          <h2 className="font-bold conflict mb-2">⚠️ {S.todayAlerts}</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {conflicts.map((b) => (
              <li key={b.id}>
                <button className="text-left underline-offset-2 hover:underline" onClick={() => ui.openBlock(b)}>
                  <b>{fmt(b.start)}</b> {byId.get(b.memberId)?.name} · {b.title}: {b.warning}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {current ? <CurrentCard block={current} data={data} meId={me.id} nowMin={nowMin} /> : (
        <section className="card p-5 text-center">
          <div className="text-3xl mb-1">🌤️</div>
          <div className="font-bold text-lg">{next ? S.freeUntil(fmt(next.start)) : S.freeRestOfDay}</div>
        </section>
      )}

      {next && (
        <section>
          <h2 className="text-sm font-bold muted uppercase tracking-wide mb-2">{S.next} · {S.inMin(next.start - nowMin)}</h2>
          <ul>
            <BlockRow block={next} byId={byId} viewerId={me.id} onOpen={() => ui.openBlock(next)} onToggleDone={next.sourceType === 'task' ? () => toggleTaskDone(data, next) : undefined} />
          </ul>
        </section>
      )}

      {upcoming.length > 1 && (
        <details className="card p-3">
          <summary className="font-semibold cursor-pointer">Más tarde hoy ({upcoming.length - 1})</summary>
          <ul className="flex flex-col gap-2 mt-3">
            {upcoming.slice(1).map((b) => (
              <BlockRow key={b.id} block={b} byId={byId} viewerId={me.id} onOpen={() => ui.openBlock(b)} onToggleDone={b.sourceType === 'task' ? () => toggleTaskDone(data, b) : undefined} />
            ))}
          </ul>
        </details>
      )}
      {!next && !current && <p className="text-center muted">{S.nothingToday}</p>}
    </div>
  );
}

function CurrentCard({ block: b, data, meId, nowMin }: { block: ScheduledBlock; data: HouseData; meId: string; nowMin: number }) {
  const ui = useUi();
  const member = data.members.find((m) => m.id === b.memberId);
  const care = b.caregiverId === meId && b.memberId !== meId;
  const total = b.end - b.start;
  const left = b.end - nowMin;
  const task = b.sourceType === 'task' ? data.tasks.find((t) => t.id === b.sourceId) : undefined;
  const color = member?.color ?? 'var(--color-brand)';
  return (
    <section className="card p-5" style={{ borderColor: color, borderWidth: 2, background: `color-mix(in srgb, ${color} 10%, var(--card))` }}>
      <div className="text-sm font-bold uppercase tracking-wide" style={{ color }}>Ahora</div>
      <div className="flex items-center gap-3 mt-2">
        <span className="text-4xl">{b.icon ?? '•'}</span>
        <div className="min-w-0">
          <div className="text-2xl font-bold leading-tight">{b.title}</div>
          {care && <div className="font-semibold mt-0.5" style={{ color }}>Con {member?.name}</div>}
        </div>
      </div>
      {task?.firstStep && (
        <div className="mt-3 text-sm rounded-xl p-3" style={{ background: 'var(--card)' }}>
          <b>👉 {S.firstStep}:</b> {task.firstStep}
        </div>
      )}
      <div className="mt-4 h-3 rounded-full overflow-hidden" style={{ background: 'var(--line)' }} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - left}>
        <div className="h-full rounded-full" style={{ width: `${((total - left) / total) * 100}%`, background: color }} />
      </div>
      <div className="flex justify-between text-sm mt-1">
        <span className="muted">{fmt(b.start)} – {fmt(b.end)}</span>
        <span className="font-bold">{S.leftMin(left)}</span>
      </div>
      <div className="flex gap-2 mt-4">
        {b.sourceType === 'task' && (
          <button className="btn btn-primary flex-1" onClick={() => toggleTaskDone(data, b)}>✓ ¡Hecho!</button>
        )}
        <button className="btn btn-ghost flex-1" onClick={() => ui.openBlock(b)}>Opciones</button>
      </div>
    </section>
  );
}
