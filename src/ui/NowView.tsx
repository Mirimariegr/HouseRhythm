import type { HouseData, ScheduledBlock, WeekPlan } from '../core/model';
import { fmt, startOfWeek } from '../core/time';
import { GoalsCard } from './Goals';
import { PendingForMe } from './Pending';
import { WeeklyReview } from './WeeklyReview';
import { dayLabel, S } from '../i18n';
import { setMe } from '../store';
import { Avatar } from './controls';
import { BlockRow } from './BlockRow';
import { badgesFor } from './blockInfo';
import { useMembers, useUi } from './ctx';
import { toggleTaskDone } from './doneToggle';
import { acceptBlock } from './accept';
import { Icon } from './icons';
import { HowItWent } from './HowItWent';
import { logOf } from './logs';
import { NewsList, type NewsItem } from './News';

function greeting(min: number) {
  if (min < 6 * 60) return 'Buenas noches';
  if (min < 13 * 60) return 'Buenos días';
  if (min < 20 * 60) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Pantalla de inicio pensada para TDAH: qué toca ahora, qué viene después y nada más. */
export function NowView({ data, plan, today, nowMin, meId, news = [], onDismiss }: { data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null; news?: NewsItem[]; onDismiss?: (ids: string[]) => void }) {
  const ui = useUi();
  const { byId, people } = useMembers(data);
  const me = meId ? byId.get(meId) : undefined;
  const day = plan.days.find((d) => d.date === today);

  if (people.length === 0) {
    return (
      <div className="panel p-6 text-center">
        <p className="display text-xl font-bold mb-1">Empieza por tu familia</p>
        <p className="text-sm muted mb-4">Personas y mascotas, con su nombre, su foto y su color.</p>
        <button className="btn btn-primary" onClick={() => ui.goto('family')}>Ir a Familia</button>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="panel p-5">
        <p className="display text-xl font-bold mb-3">{S.whoAreYou}</p>
        <div className="flex flex-col gap-2">
          {people.map((p) => (
            <button key={p.id} className="btn btn-ghost !justify-start" onClick={() => setMe(p.id)}>
              <Avatar member={p} size={34} /> {p.name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (!day) return null;

  const mine = day.blocks.filter((b) => b.memberId === me.id || b.caregiverId === me.id);
  const rank = (b: ScheduledBlock) => (b.caregiverId === me.id ? 0 : b.level === 'fixed' ? 1 : b.level === 'travel' ? 2 : 3);
  const current = mine.filter((b) => b.start <= nowMin && nowMin < b.end && !b.done).sort((a, b) => rank(a) - rank(b))[0];
  const upcoming = mine.filter((b) => b.start > nowMin && !b.done);
  const next = upcoming[0];
  const conflicts = day.blocks.filter((b) => b.severity === 'conflict' && b.end > nowMin);
  const review = mine.filter((b) => b.end <= nowMin && b.level !== 'travel' && b.sourceType !== 'task' && !logOf(data, b)).slice(-4);
  const doneCount = mine.filter((b) => b.end <= nowMin || b.done).length;

  return (
    <div className="flex flex-col gap-5 lg:max-w-3xl">
      <header className="flex items-end justify-between gap-3 pt-1">
        <div className="min-w-0">
          <div className="eyebrow first-letter:uppercase">{dayLabel(today)}</div>
          <h2 className="text-[1.45rem] min-[380px]:text-[1.7rem] font-bold leading-tight">{greeting(nowMin)}, {me.name}</h2>
        </div>
        <div className="mono text-2xl min-[380px]:text-3xl font-medium shrink-0">{fmt(nowMin)}</div>
      </header>

      <PendingForMe data={data} meId={me.id} />
      <WeeklyReview day={day} today={today} nowMin={nowMin} />

      {data.commitments.length + data.routines.length + data.tasks.length === 0 && (
        <button className="rounded-[1.4rem] p-5 text-left" style={{ background: 'var(--brand-soft)' }} onClick={() => ui.openSetup()}>
          <span className="text-3xl">🧭</span>
          <span className="block display text-xl font-bold mt-1">Montemos vuestra semana</span>
          <span className="block text-sm mt-1">Te pregunto por tu rutina, las tareas de casa y los peques. Puedes contestar hablando o escribiendo.</span>
          <span className="btn btn-primary mt-3">Empezar</span>
        </button>
      )}

      {mine.length > 0 && (
        <div className="flex items-center gap-2" aria-label={`${doneCount} de ${mine.length} cosas de hoy hechas o pasadas`}>
          <div className="flex-1 flex gap-1">
            {mine.map((b) => (
              <span key={b.id} className="h-1.5 flex-1 rounded-full" style={{ background: b.end <= nowMin || b.done ? 'var(--brand)' : b === current ? 'var(--sun)' : 'var(--line)' }} />
            ))}
          </div>
          <span className="text-xs muted mono">{doneCount}/{mine.length}</span>
        </div>
      )}

      {news.length > 0 && onDismiss && (
        <section>
          <h3 className="eyebrow mb-2">Avisos ({news.length})</h3>
          <NewsList news={news.slice(0, 3)} data={data} onDismiss={onDismiss} byId={byId} />
          {news.length > 3 && <p className="text-xs muted mt-1">Y {news.length - 3} más en la campana.</p>}
        </section>
      )}

      {review.length > 0 && (
        <section className="card p-4">
          <h3 className="font-bold mb-1">¿Cómo ha ido hoy?</h3>
          <p className="text-xs muted mb-3">Un toque por cosa. Con esto la app (y el organizador) aprenden a ajustar vuestros horarios.</p>
          <ul className="flex flex-col gap-2.5">
            {review.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2">
                <button className="min-w-0 text-left" onClick={() => ui.openBlock(b)}>
                  <span className="block text-sm font-semibold truncate">{b.icon} {b.title}</span>
                  <span className="block text-xs muted mono">{fmt(b.start)}–{fmt(b.end)}{b.caregiverId === me.id && b.memberId !== me.id ? ` · con ${byId.get(b.memberId)?.name}` : ''}</span>
                </button>
                <HowItWent data={data} b={b} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      {conflicts.length > 0 && (
        <section className="rounded-2xl p-4 conflict-bg" style={{ boxShadow: 'inset 0 0 0 1.5px var(--conflict)' }}>
          <h3 className="flex items-center gap-2 font-bold conflict mb-2"><Icon name="alert" size={18} /> Hay que resolver</h3>
          <ul className="flex flex-col gap-1.5 text-sm">
            {conflicts.map((b) => (
              <li key={b.id}>
                <button className="text-left" onClick={() => ui.openBlock(b)}>
                  <span className="mono font-medium">{fmt(b.start)}</span> {byId.get(b.memberId)?.name} · {b.title}: <span className="underline">{b.warning}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div data-tour="now">
        {current ? <CurrentCard block={current} data={data} meId={me.id} nowMin={nowMin} /> : (
          <section className="rounded-[1.4rem] p-5" style={{ background: 'var(--brand-soft)' }}>
            <div className="eyebrow" style={{ color: 'var(--brand)' }}>Ahora</div>
            <div className="display text-2xl font-bold mt-1">{next ? `Libre hasta las ${fmt(next.start)}` : 'Libre el resto del día'}</div>
            <p className="text-sm muted mt-1">{next ? 'Un buen momento para una tarea corta o para descansar.' : S.nothingToday}</p>
          </section>
        )}
      </div>

      {next && (
        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="eyebrow">{S.next}</h3>
            <span className="text-sm font-semibold" style={{ color: 'var(--brand)' }}>{S.inMin(next.start - nowMin)}</span>
          </div>
          <ul>
            <BlockRow plain block={next} byId={byId} viewerId={me.id} badges={badgesFor(data, next)} onOpen={() => ui.openBlock(next)} onToggleDone={next.sourceType === 'task' ? () => toggleTaskDone(data, next) : undefined} onAccept={next.suggested ? () => acceptBlock(data, next) : undefined} />
          </ul>
        </section>
      )}

      {upcoming.length > 1 && (
        <details className="group">
          <summary className="flex items-center justify-between cursor-pointer list-none panel px-4 py-3">
            <span className="font-semibold">Más tarde hoy</span>
            <span className="flex items-center gap-1 muted text-sm">{upcoming.length - 1} <Icon name="down" size={16} className="transition-transform group-open:rotate-180" /></span>
          </summary>
          <ul className="flex flex-col gap-2 mt-2">
            {upcoming.slice(1).map((b) => (
              <BlockRow plain key={b.id} block={b} byId={byId} viewerId={me.id} badges={badgesFor(data, b)} onOpen={() => ui.openBlock(b)} onToggleDone={b.sourceType === 'task' ? () => toggleTaskDone(data, b) : undefined} onAccept={b.suggested ? () => acceptBlock(data, b) : undefined} />
            ))}
          </ul>
        </details>
      )}

      <GoalsCard data={data} weekStart={startOfWeek(today)} today={today} meId={me.id} compact />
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
  const pct = Math.max(0, Math.min(100, ((total - left) / total) * 100));
  const check = badgesFor(data, b).check;
  return (
    <section className="rounded-[1.4rem] p-5" style={{ background: 'var(--sun-soft)', boxShadow: 'inset 0 0 0 2px var(--sun)' }}>
      <div className="flex items-center justify-between">
        <span className="eyebrow" style={{ color: 'var(--warn)' }}>Ahora</span>
        <span className="mono text-sm muted">{fmt(b.start)} – {fmt(b.end)}</span>
      </div>
      <div className="flex items-center gap-3 mt-3">
        {b.icon && <span className="text-[2.4rem] leading-none">{b.icon}</span>}
        <div className="min-w-0">
          <div className="display text-[1.75rem] font-bold leading-tight">{b.title}</div>
          {care && member && (
            <div className="flex items-center gap-1.5 mt-1 font-semibold" style={{ color: member.color }}>
              <Avatar member={member} size={22} /> {member.kind === 'pet' ? `Con ${member.name}` : `Vas con ${member.name}`}
            </div>
          )}
        </div>
      </div>
      {task?.firstStep && (
        <div className="mt-4 rounded-2xl p-3 text-sm" style={{ background: 'var(--card)' }}>
          <div className="eyebrow mb-0.5">{S.firstStep}</div>
          {task.firstStep}
        </div>
      )}
      <div className="mt-4 h-2.5 rounded-full overflow-hidden" style={{ background: 'color-mix(in srgb, var(--sun) 30%, transparent)' }} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - left}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--sun)' }} />
      </div>
      <div className="text-right text-sm font-bold mt-1.5">{S.leftMin(left)}</div>
      <div className="flex gap-2 mt-3">
        {b.sourceType === 'task' && (
          <button className="btn btn-primary flex-1" onClick={() => toggleTaskDone(data, b)}><Icon name="check" size={18} strokeWidth={2.4} /> Hecho</button>
        )}
        <button className="btn btn-ghost flex-1" onClick={() => ui.openBlock(b)}>
          {check ? <span className="whitespace-nowrap">✅ <span className="mono">{check[0]}/{check[1]}</span> · Ver</span> : 'Ver detalles'}
        </button>
      </div>
    </section>
  );
}
