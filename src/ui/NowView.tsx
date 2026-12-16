import { mealsToConfirm, menuWarnings } from '../core/food';
import { MealCheckCard } from './FoodView';
import type { HouseData, ScheduledBlock, Task, WeekPlan } from '../core/model';
import { addDays, fmt } from '../core/time';
import { PendingForMe } from './Pending';
import { WeeklyReview, weeklyDue } from './WeeklyReview';
import { useFeatures } from './features';
import { useState, type ReactNode } from 'react';
import { dayLabel, S } from '../i18n';
import { setMe, upsert, useApp } from '../store';
import { usePushOn } from './Avisos';
import { pushSupported } from '../data/push';
import { Avatar } from './controls';
import { BlockRow } from './BlockRow';
import { badgesFor } from './blockInfo';
import { useMembers, useUi } from './ctx';
import { toggleTaskDone } from './doneToggle';
import { acceptBlock } from './accept';
import { Casi, Icon } from './icons';
import { HowItWent } from './HowItWent';
import { logOf } from './logs';
import { NewsList, type NewsItem } from './News';
import { ResolveCard } from './Resolve';
import { StartButton } from './Focus';

function greeting(min: number) {
  if (min < 6 * 60) return 'Buenas noches';
  if (min < 13 * 60) return 'Buenos días';
  if (min < 20 * 60) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Pantalla de inicio pensada para TDAH: qué toca ahora, qué viene después y nada más. */
export function NowView({ data, plan, today, nowMin, meId, news = [], onDismiss }: { data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null; news?: NewsItem[]; onDismiss?: (ids: string[]) => void }) {
  const ui = useUi();
  const features = useFeatures();
  const [showAll, setShowAll] = useState(false);
  const [pushOn] = usePushOn();
  const mode = useApp().mode;
  const [pushLater, setPushLater] = useState(() => { try { return localStorage.getItem('houserhythm:push-later') === '1'; } catch { return false; } });
  const [, setTick] = useState(0);
  const bump = () => setTick((x) => x + 1);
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
  // Lo que ya pasó y nadie ha apuntado: rutinas y citas sin registro, y tareas sin marcar.
  const pastAll = mine.filter((b) => b.end <= nowMin && b.level !== 'travel' && (b.sourceType === 'task' ? !b.done && !b.suggested : !logOf(data, b)));
  const review = pastAll.filter((b, i) => pastAll.findIndex((x) => x.sourceId === b.sourceId && x.sourceType === b.sourceType) === i).slice(-5);
  const doneCount = mine.filter((b) => b.end <= nowMin || b.done).length;

  return (
    <div className="flex flex-col gap-5 lg:max-w-3xl">
      <header className="flex items-center gap-3 pt-1">
        <Casi size={58} />
        <div className="min-w-0">
          <div className="text-sm font-bold muted first-letter:uppercase">{dayLabel(today)} · <span className="mono">{fmt(nowMin)}</span></div>
          <h2 className="text-[1.5rem] min-[380px]:text-[1.75rem] font-black leading-tight">¡{greeting(nowMin)}, {me.name}!</h2>
        </div>
      </header>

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

      <div data-tour="now">
        {current ? <CurrentCard block={current} data={data} meId={me.id} nowMin={nowMin} /> : (
          <section className="rounded-[1.4rem] p-5" style={{ background: 'var(--brand-soft)' }}>
            <div className="eyebrow" style={{ color: 'var(--brand)' }}>Ahora</div>
            <div className="display text-2xl font-bold mt-1">{next ? `Libre hasta las ${fmt(next.start)}` : 'Libre el resto del día'}</div>
            <p className="text-sm muted mt-1">{next ? 'Un buen momento para una tarea corta o para descansar.' : S.nothingToday}</p>
          </section>
        )}
      </div>

      {(() => {
        // Una cosa cada vez: lo más urgente arriba y el resto plegado (TDAH: menos ruido).
        const slots: { key: string; node: ReactNode }[] = [];
        if (data.tasks.some((t) => t.pendingFor === me.id && !t.done)) slots.push({ key: 'pending', node: <PendingForMe data={data} meId={me.id} /> });
        if ((features.howItWent || review.some((b) => b.sourceType === 'task')) && review.length > 0) slots.push({ key: 'review', node: (
        <section className="card p-4">
          <h3 className="font-bold mb-1">¿Cómo ha ido hoy? <span className="text-sm muted font-normal">· {review.length}</span></h3>
          <p className="text-xs muted mb-3">Un toque por cosa. Con esto la app (y el organizador) aprenden a ajustar vuestros horarios.</p>
          <ul className="flex flex-col gap-2.5">
            {review.filter((b) => features.howItWent || b.sourceType === 'task').map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2">
                <button className="min-w-0 text-left" onClick={() => ui.openBlock(b)}>
                  <span className="block text-sm font-semibold truncate">{b.icon} {b.title}</span>
                  <span className="block text-xs muted mono">{fmt(b.start)}–{fmt(b.end)}{b.caregiverId === me.id && b.memberId !== me.id ? ` · con ${byId.get(b.memberId)?.name}` : ''}</span>
                </button>
                {b.sourceType === 'task' ? (
                  <span className="flex gap-1.5 shrink-0">
                    <button className="btn btn-soft !min-h-9 !px-2.5 text-sm" aria-label="Hecha" onClick={() => toggleTaskDone(data, b)}><Icon name="check" size={16} /></button>
                    <button className="btn btn-ghost !min-h-9 !px-2.5 text-sm" onClick={() => {
                      const t = data.tasks.find((x) => x.id === b.sourceId);
                      if (t) upsert<Task>('tasks', { ...t, date: addDays(today, 1), weekOf: undefined, accepted: false });
                    }}>Mañana</button>
                  </span>
                ) : <HowItWent data={data} b={b} compact />}
              </li>
            ))}
          </ul>
        </section>
        ) });
        const mealsDue = features.food ? mealsToConfirm(data.meals ?? [], me.id, today, nowMin) : [];
        if (mealsDue.length > 0) slots.push({ key: 'meals', node: <MealCheckCard meals={mealsDue} memberId={me.id} /> });
        const dietWarn = features.food ? menuWarnings(data, today, today).filter((w) => w.date === today && w.memberId === me.id) : [];
        if (dietWarn.length > 0) slots.push({ key: 'diet', node: (
          <section className="rounded-2xl p-4 warn-bg">
            <h3 className="font-bold">🥗 El menú de hoy no cuadra con tu plan</h3>
            <p className="text-sm mt-1">{dietWarn.map((w) => w.text).join(' · ')}.</p>
            <button className="btn btn-ghost w-full !min-h-10 text-sm mt-2" onClick={() => ui.goto('shop')}>Ver el menú</button>
          </section>
        ) });
        if (conflicts.length > 0) slots.push({ key: 'resolve', node: <ResolveCard data={data} conflicts={conflicts} meId={me.id} dayBlocks={day.blocks} /> });
        if (weeklyDue(day, today, nowMin)) slots.push({ key: 'weekly', node: <WeeklyReview day={day} today={today} nowMin={nowMin} onDone={bump} /> });
        if (news.length > 0 && onDismiss) slots.push({ key: 'news', node: (
        <section>
          <h3 className="eyebrow mb-2">Avisos ({news.length})</h3>
          <NewsList news={news.slice(0, 3)} data={data} onDismiss={onDismiss} byId={byId} />
          {news.length > 3 && <p className="text-xs muted mt-1">Y {news.length - 3} más en la campana.</p>}
        </section>
        ) });
        if (mode === 'supabase' && pushOn === false && !pushLater && pushSupported()) slots.push({ key: 'push', node: (
          <section className="rounded-[1.4rem] p-4 flex items-start gap-3" style={{ background: 'var(--brand-soft)' }}>
            <span className="text-2xl">🔔</span>
            <span className="flex-1 min-w-0">
              <span className="block font-bold">Activa los avisos</span>
              <span className="block text-sm">Te aviso 5 minutos antes de cada cosa, y el domingo para organizar la semana.</span>
              <span className="flex gap-2 mt-2">
                <button className="btn btn-primary !min-h-9 text-sm" onClick={() => ui.goto('settings')}>Activar</button>
                <button className="btn btn-ghost !min-h-9 text-sm" onClick={() => { try { localStorage.setItem('houserhythm:push-later', '1'); } catch { /* */ } setPushLater(true); }}>Ahora no</button>
              </span>
            </span>
          </section>
        ) });
        if (slots.length === 0) return null;
        const shown = showAll ? slots : slots.slice(0, 1);
        return (
          <div className="flex flex-col gap-3">
            {shown.map((x) => <div key={x.key} className="flex flex-col">{x.node}</div>)}
            {slots.length > 1 && (
              <button className="text-sm muted underline self-start" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Ver solo lo primero' : `Y ${slots.length - 1} ${slots.length === 2 ? 'cosa' : 'cosas'} más para después`}
              </button>
            )}
          </div>
        );
      })()}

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
    <section className="card p-5" style={{ boxShadow: '0 10px 30px color-mix(in srgb, var(--brand) 16%, transparent)' }}>
      <div className="flex items-center justify-between">
        <span className="eyebrow" style={{ color: 'var(--brand)' }}>Ahora toca</span>
        <span className="mono text-sm muted">{fmt(b.start)} – {fmt(b.end)}</span>
      </div>
      <div className="flex items-center gap-3 mt-3">
        {b.icon && <span className="blob w-16 h-16 text-[2.1rem]" style={{ background: 'var(--brand-soft)' }}>{b.icon}</span>}
        <div className="min-w-0">
          <div className="display text-[1.65rem] font-black leading-tight">{b.title}</div>
          {care && member && (
            <div className="flex items-center gap-1.5 mt-1 font-semibold" style={{ color: member.color }}>
              <Avatar member={member} size={22} /> {member.kind === 'pet' ? `Con ${member.name}` : `Vas con ${member.name}`}
            </div>
          )}
        </div>
      </div>
      {task?.firstStep && (
        <div className="mt-4 rounded-2xl p-3 text-[15px] font-bold" style={{ background: 'var(--sun-soft)' }}>
          <div className="text-xs font-bold mb-0.5" style={{ color: 'var(--warn)' }}>Para arrancar</div>
          {task.firstStep}
        </div>
      )}
      <div className="mt-4 h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-deep)' }} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - left}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--sun)' }} />
      </div>
      <div className="text-right text-sm font-bold mt-1.5">{S.leftMin(left)}</div>
      <StartButton data={data} block={b} nowMin={nowMin} className="w-full mt-3" />
      <div className="flex gap-2 mt-2">
        {b.sourceType === 'task' && (
          <button className="btn btn-ghost flex-1" onClick={() => toggleTaskDone(data, b)}><Icon name="check" size={18} strokeWidth={2.4} /> Ya está</button>
        )}
        <button className="btn btn-ghost flex-1" onClick={() => ui.openBlock(b)}>
          {check ? <span className="whitespace-nowrap">✅ <span className="mono">{check[0]}/{check[1]}</span> · Ver</span> : 'Ver detalles'}
        </button>
      </div>
    </section>
  );
}
