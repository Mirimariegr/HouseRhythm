import { useEffect, useMemo, useState } from 'react';
import type { Chore, ChoreFreq, ChoreOwner, HouseData, Member, Reward } from '../core/model';
import {
  autoDistribute, badgesFor, canRedeem, CHORE_IDEAS, completeChore, dueLabel, dueState, EFFORT_LABEL, freqLabel, ownerOf, pointsFor, pointsToday,
  quickPick, REWARD_IDEAS, scoreFor, toDistribute, usualMissing, weekSummary, type DueState,
} from '../core/chores';
import { addDays, startOfWeek, weekday } from '../core/time';
import { uid } from '../core/ids';
import { t } from '../i18n';
import { remove, showToast, upsert } from '../store';
import { Avatar, ConfirmButton, Field, IconPicker, Segmented, Sheet, Toggle, WeekdayPicker } from './controls';
import { Casi, Icon } from './icons';
import { MicButton } from './Voice';
import { parseChore, type ParsedChore } from '../core/choreParse';
import { celebrate } from './Celebrate';
import casaSql from '../../supabase/migrations/0008_casa.sql?raw';

const ICONS = ['🧹', '🍽️', '🧺', '👕', '🗑️', '🛁', '🛏️', '🪣', '🧽', '🪴', '🛒', '🐶', '🐱', '🍳', '🧊', '🚗', '📦', '💡', '🧸', '📬'];

export const people = (data: HouseData) => data.members.filter((m) => m.kind === 'person' && !m.inactive).sort((a, b) => a.order - b.order);
const ws = (data: HouseData) => data.household.weekStartsOn ?? 1;
const plural = (n: number, one: string, many: string) => t(n === 1 ? one : many, { n });

/** Quién la tiene asignada ahora (si lleva retraso, cuenta la semana actual). */
function ownerNow(data: HouseData, c: Chore, today: string) {
  const s = dueState(c, today);
  return ownerOf(c, s.due && s.due > today ? s.due : today, ws(data));
}

/** ¿Me toca? Mía o sin dueño. */
export const isMineFn = (data: HouseData, today: string, meId: string | null) => (c: Chore) => {
  const o = ownerNow(data, c, today);
  return !o || o === meId;
};

/** Marcar hecha: suma puntos, celebra (nivel, pegatina o premio) y deja deshacer. */
export function doChore(data: HouseData, c: Chore, by: string, today: string) {
  const before = scoreFor(data, by, today, ws(data));
  const badgesBefore = new Set(badgesFor(data, by).filter((b) => b.got).map((b) => b.id));
  const { points, bonus } = pointsToday(c, today);
  const next = completeChore(c, by, today, people(data));
  upsert<Chore>('chores', next);
  const after0 = { ...data, chores: (data.chores ?? []).map((x) => (x.id === c.id ? next : x)) };
  const after = scoreFor(after0, by, today, ws(data));
  const newBadge = badgesFor(after0, by).find((b) => b.got && !badgesBefore.has(b.id));
  const unlocked = (data.rewards ?? []).find((r) => !canRedeem(r, by, before.balance) && canRedeem(r, by, after.balance));
  const name = data.members.find((m) => m.id === by)?.name;
  const extra = bonus ? t('+{n} por hacerla a tiempo', { n: bonus }) : undefined;
  if (after.level.n > before.level.n) celebrate({ points, title: t('¡Nivel {n}: {name}!', { n: after.level.n, name: after.level.name }), sub: extra, big: true });
  else if (newBadge) celebrate({ points, title: t('¡Pegatina nueva! {icon} {label}', { icon: newBadge.icon, label: newBadge.label }), sub: extra, big: true });
  else if (unlocked) celebrate({ points, title: t('¡Ya puedes canjear {r}!', { r: `${unlocked.icon ?? '🎁'} ${unlocked.title}` }), sub: extra, big: true });
  else celebrate({ points, title: c.shopping ? t('¡Compra hecha!') : t('¡Hecho!'), sub: after.streak >= 2 ? t('🔥 {n} días seguidos', { n: after.streak }) : extra ?? (name && by !== c.assigneeId ? t('Para {name}', { name }) : undefined) });
  showToast(t('{icon} «{title}» hecha', { icon: c.icon ?? '✅', title: c.title }), () => upsert<Chore>('chores', c));
}

// ───────────────────────── Pantalla «Casa» ─────────────────────────

export function ChoresView({ data, today, meId }: { data: HouseData; today: string; meId: string | null }) {
  const chores = useMemo(() => (data.chores ?? []).filter((c) => !c.archived), [data.chores]);
  const fam = people(data);
  const byId = new Map(data.members.map((m) => [m.id, m]));
  const [who, setWho] = useState<'me' | 'all'>(meId ? 'me' : 'all');
  const [edit, setEdit] = useState<{ open: boolean; chore?: Chore; idea?: Partial<Chore> }>({ open: false });
  const [shopId, setShopId] = useState<string | null>(null);
  const [split, setSplit] = useState<string | null>(null);
  const [reward, setReward] = useState<{ open: boolean; reward?: Reward; idea?: Partial<Reward> }>({ open: false });
  const [later, setLater] = useState(false);
  const [ten, setTen] = useState(false);
  const missing = data.missing?.includes('chores') || data.missing?.includes('rewards');

  // Domingo: se reparte la semana que empieza mañana. Otro día: lo que quede de esta.
  const isSunday = weekday(today) === 0;
  const thisWeek = startOfWeek(today, ws(data));
  const splitWeek = isSunday && ws(data) === 1 ? addDays(today, 1) : thisWeek;
  const pendingSplit = toDistribute(chores, splitWeek);

  const mine = isMineFn(data, today, meId);
  const shown = chores.filter((c) => who === 'all' || mine(c));
  const groups: Record<DueState, Chore[]> = { late: [], today: [], week: [], later: [], finished: [] };
  for (const c of shown) groups[dueState(c, today).state].push(c);
  const byDue = (a: Chore, b: Chore) => (dueState(a, today).due ?? '').localeCompare(dueState(b, today).due ?? '');
  Object.values(groups).forEach((g) => g.sort(byDue));
  const nowList = [...groups.late, ...groups.today];
  const doneToday = shown.filter((c) => c.lastDone === today);
  const open = (c: Chore) => (c.shopping ? setShopId(c.id) : setEdit({ open: true, chore: c }));
  const row = (c: Chore) => <ChoreRow key={c.id} c={c} data={data} today={today} meId={meId} byId={byId} onOpen={() => open(c)} />;
  const canTen = !!quickPick(chores, today, mine);

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start lg:gap-8 pb-6">
      <div className="flex flex-col gap-4 lg:sticky lg:top-16">
        {missing && <SetupCard />}
        <WeekSummaryCard data={data} today={today} />
        {meId && <ScoreCard data={data} meId={meId} today={today} />}
        <FamilyWeek data={data} today={today} />
        {pendingSplit.length > 0 && !missing && (
          <button className="rounded-[1.4rem] p-4 text-left flex items-center gap-3" style={{ background: 'var(--sun-soft)' }} onClick={() => setSplit(splitWeek)}>
            <span className="text-3xl">🗓️</span>
            <span className="flex-1 min-w-0">
              <span className="block font-extrabold">{isSunday ? t('Reparto del domingo') : t('Reparto de la semana')}</span>
              <span className="block text-sm">{splitWeek === thisWeek
                ? plural(pendingSplit.length, '{n} tarea está sin dueño esta semana.', '{n} tareas están sin dueño esta semana.')
                : plural(pendingSplit.length, '{n} tarea está sin dueño la semana que viene.', '{n} tareas están sin dueño la semana que viene.')} {t('Elegid quién hace qué.')}</span>
            </span>
            <Icon name="right" size={18} />
          </button>
        )}
        {chores.length > 0 && <QuickChore data={data} today={today} meId={meId} disabled={missing} onMore={(idea) => setEdit({ open: true, idea })} />}
      </div>

      <div className="flex flex-col gap-4 min-w-0">
        {chores.length === 0 ? (
          <Ideas data={data} today={today} meId={meId} disabled={missing} onMore={(idea) => setEdit({ open: true, idea })} />
        ) : (
          <>
            {fam.length > 1 && meId && (
              <Segmented value={who} onChange={setWho} options={[{ value: 'me', label: t('Las mías') }, { value: 'all', label: t('Toda la casa') }]} />
            )}
            {canTen && (
              <button className="rounded-[1.4rem] p-4 flex items-center gap-3 text-left" style={{ background: 'var(--sage-soft)' }} onClick={() => setTen(true)}>
                <span className="text-3xl">⏱️</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-extrabold">{t('Solo 10 minutos')}</span>
                  <span className="block text-sm">{t('¿Te cuesta arrancar? Te doy una tarea corta y una cuenta atrás. Nada más.')}</span>
                </span>
                <Icon name="right" size={18} />
              </button>
            )}
            <section>
              <div className="flex items-baseline justify-between mb-2">
                <h3 className="text-lg font-extrabold">{t('Toca hoy')}</h3>
                {nowList.length > 0 && <span className="text-sm muted">{t('{n} ⭐ en juego', { n: nowList.reduce((s, c) => s + pointsToday(c, today).points, 0) })}</span>}
              </div>
              {nowList.length === 0 ? (
                <div className="card p-5 flex items-center gap-3">
                  <Casi size={48} />
                  <div>
                    <div className="font-extrabold">{doneToday.length ? t('¡Todo hecho por hoy!') : t('Hoy no toca nada')}</div>
                    <div className="text-sm muted">{doneToday.length ? plural(doneToday.length, '{n} hecha. A descansar.', '{n} hechas. A descansar.') : t('Si te apetece, adelanta algo de abajo: también suma.')}</div>
                  </div>
                </div>
              ) : (
                <ul className="card divide-y line">{nowList.map(row)}</ul>
              )}
            </section>
            {groups.week.length > 0 && (
              <section>
                <h3 className="text-lg font-extrabold mb-2">{t('Esta semana')}</h3>
                <ul className="card divide-y line">{groups.week.map(row)}</ul>
              </section>
            )}
            {groups.later.length > 0 && (
              <section>
                <button className="flex items-center justify-between w-full mb-2" onClick={() => setLater(!later)} aria-expanded={later}>
                  <h3 className="text-lg font-extrabold">{t('Más adelante')} <span className="text-sm muted font-semibold">· {groups.later.length}</span></h3>
                  <Icon name="down" size={18} className={later ? 'rotate-180' : ''} />
                </button>
                {later && <ul className="card divide-y line">{groups.later.map(row)}</ul>}
              </section>
            )}
            {who === 'me' && shown.length < chores.length && (
              <p className="text-sm muted text-center">{plural(chores.length - shown.length, 'Hay {n} tarea de otras personas.', 'Hay {n} tareas de otras personas.')} <button className="underline font-semibold" onClick={() => setWho('all')}>{t('Ver toda la casa')}</button></p>
            )}
          </>
        )}
        <Rewards data={data} meId={meId} today={today} disabled={missing} onEdit={(r) => setReward({ open: true, reward: r })} onNew={(idea) => setReward({ open: true, idea })} />
      </div>

      <ChoreSheet open={edit.open} chore={edit.chore} idea={edit.idea} data={data} today={today} meId={meId} onClose={() => setEdit({ open: false })} />
      <ShopSheet choreId={shopId} data={data} today={today} meId={meId} onClose={() => setShopId(null)} onEdit={(c) => { setShopId(null); setEdit({ open: true, chore: c }); }} />
      <Sheet open={!!split} onClose={() => setSplit(null)} title={t('Reparto de la semana')}>
        {split && <SplitList weekStart={split} data={data} />}
        <button className="btn btn-primary w-full mt-2" onClick={() => setSplit(null)}>{t('Listo')}</button>
      </Sheet>
      <RewardSheet open={reward.open} reward={reward.reward} idea={reward.idea} data={data} onClose={() => setReward({ open: false })} />
      {ten && <TenMinutes data={data} today={today} meId={meId} onClose={() => setTen(false)} />}
    </div>
  );
}

function ChoreRow({ c, data, today, meId, byId, onOpen }: { c: Chore; data: HouseData; today: string; meId: string | null; byId: Map<string, Member>; onOpen: () => void }) {
  const s = dueState(c, today);
  const owner = ownerNow(data, c, today);
  const m = owner ? byId.get(owner) : undefined;
  const doneNow = c.lastDone === today && s.state !== 'today' && s.state !== 'late';
  const by = meId ?? owner ?? people(data)[0]?.id;
  const toBuy = c.items?.filter((i) => !i.checked).length ?? 0;
  const whoLabel = m ? m.name : c.owner === 'sunday' ? t('Sin repartir') : t('Cualquiera');
  const pts = pointsToday(c, today);
  return (
    <li className="flex items-center gap-3 p-3 line">
      <button className="check-ring" aria-pressed={doneNow} aria-label={t('Marcar «{title}» como hecha', { title: c.title })} disabled={!by || doneNow}
        onClick={() => (c.shopping && toBuy > 0 && !c.items?.some((i) => i.checked) ? onOpen() : by && doChore(data, c, by, today))}>
        <Icon name="check" size={20} strokeWidth={2.6} />
      </button>
      <button className="flex-1 min-w-0 text-left" onClick={onOpen}>
        <span className="block font-bold leading-snug">{c.icon} {c.title}</span>
        <span className="block text-xs muted mt-0.5">
          <span className="font-bold" style={{ color: s.state === 'late' ? 'var(--warn)' : s.state === 'today' ? 'var(--brand)' : undefined }}>{doneNow ? t('Hecha hoy') : dueLabel(s)}</span>
          {' · '}{freqLabel(c.freq)}{' · '}{whoLabel}{c.owner === 'rotate' ? ` (${t('turnos')})` : ''}
          {c.shopping && <> · <b>🛒 {toBuy ? t('{n} por comprar', { n: toBuy }) : t('lista vacía')}</b></>}
        </span>
      </button>
      <span className="text-xs font-extrabold px-2 py-1 rounded-full shrink-0" title={pts.bonus ? t('+{n} por hacerla a tiempo', { n: pts.bonus }) : undefined}
        style={{ background: 'var(--sun-soft)', color: 'var(--on-sun)' }}>+{pts.points}</span>
      {m && <Avatar member={m} size={28} />}
    </li>
  );
}

function ScoreCard({ data, meId, today }: { data: HouseData; meId: string; today: string }) {
  const s = scoreFor(data, meId, today, ws(data));
  const pct = Math.round(((s.earned - s.level.from) / (s.level.to - s.level.from)) * 100);
  const badges = badgesFor(data, meId);
  const got = badges.filter((b) => b.got).length;
  return (
    <section className="card p-4">
      <div className="flex items-center gap-3">
        <Casi size={52} />
        <div className="flex-1 min-w-0">
          <div className="eyebrow">{t('Nivel {n}', { n: s.level.n })}</div>
          <div className="text-xl font-extrabold leading-tight">{s.level.name}</div>
        </div>
        <div className="text-right">
          <div className="display text-3xl font-black leading-none" style={{ color: 'var(--brand)' }}>{s.balance}</div>
          <div className="text-xs muted font-bold">{t('⭐ para premios')}</div>
        </div>
      </div>
      <div className="bar mt-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('Hacia el siguiente nivel')}><span style={{ width: `${pct}%` }} /></div>
      <div className="flex items-center justify-between gap-2 mt-2 text-xs muted">
        <span>{t('{n} ⭐ para el nivel {l}', { n: s.level.to - s.earned, l: s.level.n + 1 })}</span>
        <span>{t('Esta semana: {n} hechas · {p} ⭐', { n: s.weekCount, p: s.week })}</span>
      </div>
      {s.streak >= 2 && <div className="mt-3"><span className="sticker text-xs">{t('🔥 {n} días seguidos', { n: s.streak })}</span></div>}
      <details className="mt-3">
        <summary className="text-sm font-bold cursor-pointer">{t('Pegatinas')} · {got}/{badges.length}</summary>
        <ul className="grid grid-cols-4 gap-2 mt-2">
          {badges.map((b) => (
            <li key={b.id} className="flex flex-col items-center text-center gap-0.5" title={b.hint}>
              <span className={`text-2xl w-12 h-12 flex items-center justify-center rounded-2xl ${b.got ? '' : 'grayscale opacity-40'}`} style={{ background: b.got ? 'var(--sun-soft)' : 'var(--bg-deep)' }}>{b.icon}</span>
              <span className="text-[11px] leading-tight font-semibold">{b.got ? b.label : b.hint}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** Domingo y lunes: cómo ha ido la semana en casa. Se puede cerrar. */
function WeekSummaryCard({ data, today }: { data: HouseData; today: string }) {
  const wd = weekday(today);
  const week = wd === 0 ? startOfWeek(today, ws(data)) : wd === 1 ? addDays(startOfWeek(today, ws(data)), -7) : null;
  const key = `houserhythm:week-summary:${week}`;
  const [hidden, setHidden] = useState(() => { try { return !!localStorage.getItem(key); } catch { return false; } });
  if (!week || hidden) return null;
  const sum = weekSummary(data.chores ?? [], week);
  if (!sum.total) return null;
  const byId = new Map(data.members.map((m) => [m.id, m]));
  return (
    <section className="rounded-[1.4rem] p-4" style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-3xl">🎉</span>
        <button aria-label={t('Cerrar')} className="opacity-80" onClick={() => { try { localStorage.setItem(key, '1'); } catch { /* */ } setHidden(true); }}><Icon name="x" size={18} /></button>
      </div>
      <p className="display text-xl font-extrabold mt-1">{wd === 0 ? t('Esta semana la casa ha hecho {n} tareas', { n: sum.total }) : t('La semana pasada la casa hizo {n} tareas', { n: sum.total })}</p>
      <p className="text-sm opacity-90">{t('{n} ⭐ entre todos. ¡Bien hecho!', { n: sum.points })}</p>
      <div className="flex flex-wrap gap-2 mt-3">
        {sum.byMember.map((x) => (
          <span key={x.id} className="chip !pl-1 !min-h-9 text-sm" style={{ color: 'var(--ink)' }}><Avatar member={byId.get(x.id)} size={24} /> {byId.get(x.id)?.name ?? '—'} · {x.count}</span>
        ))}
      </div>
    </section>
  );
}

/** Entre todos: cuánto lleva cada uno esta semana. Sin ranking: suma para la casa. */
function FamilyWeek({ data, today }: { data: HouseData; today: string }) {
  const fam = people(data);
  if (fam.length < 2 || !(data.chores ?? []).length) return null;
  const rows = fam.map((m) => ({ m, s: scoreFor(data, m.id, today, ws(data)) }));
  const total = rows.reduce((a, r) => a + r.s.weekCount, 0);
  return (
    <section className="panel p-3">
      <div className="text-sm font-bold mb-2">🏠 {plural(total, 'Entre todos, esta semana: {n} tarea', 'Entre todos, esta semana: {n} tareas')}</div>
      <div className="flex flex-wrap gap-2">
        {rows.map(({ m, s }) => (
          <span key={m.id} className="chip !pl-1 !min-h-9 text-sm"><Avatar member={m} size={24} /> {m.name} · {s.week} ⭐</span>
        ))}
      </div>
    </section>
  );
}

function Ideas({ data, today, meId, disabled, onMore }: { data: HouseData; today: string; meId: string | null; disabled?: boolean; onMore: (idea: Partial<Chore>) => void }) {
  return (
    <section className="card p-5">
      <div className="flex items-center gap-3 mb-4">
        <Casi size={56} />
        <div>
          <h3 className="text-xl font-extrabold leading-tight">{t('Las tareas de casa, sin discutir')}</h3>
          <p className="text-sm muted">{t('Cada tarea dice cada cuánto toca y quién la hace. Al hacerla ganas ⭐ para canjear premios.')}</p>
        </div>
      </div>
      <QuickChore data={data} today={today} meId={meId} disabled={disabled} onMore={onMore} bare allIdeas />
    </section>
  );
}

/** Quién la hace si no se dice: en casa de uno, tú; si sois más, por turnos entre todos. */
function defaultOwner(data: HouseData, meId: string | null): Pick<Chore, 'owner' | 'assigneeId'> {
  const fam = people(data);
  if (fam.length <= 1) return { owner: 'fixed', assigneeId: fam[0]?.id ?? meId ?? undefined };
  return { owner: 'rotate', assigneeId: (fam.find((m) => m.id === meId) ?? fam[0]).id };
}

/** Tarea lista para guardar a partir de lo entendido (y lo típico para lo que no se ha dicho). */
export function choreFromParsed(p: ParsedChore, data: HouseData, today: string, meId: string | null): Chore {
  const who = p.owner ? { owner: p.owner, assigneeId: p.assigneeId ?? p.candidates?.[0], candidates: p.candidates } : defaultOwner(data, meId);
  return {
    id: uid('ch'), householdId: data.household.id, title: p.title, icon: p.icon, freq: p.freq, effort: p.effort,
    startDate: today, history: [], ...who, ...(p.shopping ? { shopping: true, items: [] } : {}),
  };
}

/** Un nombre de la familia para los ejemplos (mejor alguien que no seas tú). */
const exampleName = (data: HouseData, meId: string | null) => { const fam = people(data); return (fam.find((m) => m.id !== meId) ?? fam[0])?.name ?? 'Alex'; };

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Escribir (o dictar) una tarea de corrido y tenerla al momento. Debajo, ideas que se añaden de un toque. */
function QuickChore({ data, today, meId, disabled, onMore, bare, allIdeas }: { data: HouseData; today: string; meId: string | null; disabled?: boolean; onMore: (idea: Partial<Chore>) => void; bare?: boolean; allIdeas?: boolean }) {
  const fam = people(data);
  const byId = new Map(data.members.map((m) => [m.id, m]));
  const [text, setText] = useState('');
  const [moreIdeas, setMoreIdeas] = useState(false);
  const p = text.trim().length > 1 ? parseChore(text, fam) : null;
  const preview = p ? choreFromParsed(p, data, today, meId) : null;
  const add = (c: Chore | null) => {
    if (!c || disabled) return;
    upsert<Chore>('chores', c);
    showToast(t('«{title}» añadida', { title: c.title }), () => remove('chores', c.id));
  };
  const existing = (data.chores ?? []).filter((c) => !c.archived);
  const ideas = CHORE_IDEAS.filter((i) => !existing.some((c) => sameTitle(c.title, i.title)));
  const visible = allIdeas || moreIdeas ? ideas : ideas.slice(0, 4);
  const whoLabel = (c: Chore) => c.owner === 'rotate'
    ? `${t('Por turnos')}${c.candidates?.length ? ` · ${c.candidates.map((id) => byId.get(id)?.name).join(', ')}` : ''}`
    : c.owner === 'sunday' ? t('El domingo') : c.assigneeId ? byId.get(c.assigneeId)?.name ?? t('Cualquiera') : t('Cualquiera');

  return (
    <section className={bare ? '' : 'card p-4'}>
      <label htmlFor="quick-chore" className="eyebrow block mb-2">{t('Añadir una tarea de casa')}</label>
      <div className="flex gap-2">
        <input id="quick-chore" className="field flex-1 min-w-0" value={text} disabled={disabled} enterKeyHint="done"
          placeholder={t('Ej.: basura cada 2 días')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(preview); setText(''); } }} />
        <MicButton value={text} onText={setText} />
        <button className="btn btn-primary !px-3 shrink-0" disabled={!preview || disabled} aria-label={t('Añadir')} onClick={() => { add(preview); setText(''); }}><Icon name="plus" size={20} /></button>
      </div>
      {preview ? (
        <div className="mt-2 rounded-xl px-3 py-2 text-sm flex items-center gap-2" style={{ background: 'var(--brand-soft)' }}>
          <span className="text-lg">{preview.icon}</span>
          <span className="flex-1 min-w-0">
            <b>{preview.title}</b>
            <span className="block text-xs muted">{freqLabel(preview.freq)} · {whoLabel(preview)}{preview.shopping ? ` · 🛒 ${t('con lista')}` : ''}</span>
          </span>
          <button className="text-xs font-bold underline shrink-0" onClick={() => { onMore(preview); setText(''); }}>{t('Ajustar')}</button>
        </div>
      ) : (
        <p className="text-xs muted mt-2">{t('Escríbela como la dirías: qué, cada cuánto y quién («basura cada 2 días, {name}»). Lo que no digas, lo pongo yo y luego se puede cambiar.', { name: exampleName(data, meId) })}</p>
      )}
      {ideas.length > 0 && (
        <>
          <div className="eyebrow mt-4 mb-2">{t('O toca una idea y ya está')}</div>
          <div className="flex flex-wrap gap-2">
            {visible.map((i) => (
              <button key={i.title} className="chip" disabled={disabled}
                onClick={() => add(choreFromParsed({ ...i, said: { freq: true, who: false } }, data, today, meId))}>
                {i.icon} {i.title} <span className="muted text-xs">· {freqLabel(i.freq)}</span>
              </button>
            ))}
            {!allIdeas && !moreIdeas && ideas.length > visible.length && (
              <button className="chip" onClick={() => setMoreIdeas(true)}>{t('+{n} ideas', { n: ideas.length - visible.length })}</button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function SetupCard() {
  const [copied, setCopied] = useState(false);
  return (
    <section className="rounded-[1.4rem] p-4 warn-bg">
      <h3 className="font-extrabold">{t('Falta un paso (solo una vez)')}</h3>
      <p className="text-sm mt-1">{t('Para guardar las tareas de casa y los premios, la base de datos necesita dos tablas nuevas.')}</p>
      <ol className="text-sm mt-2 list-decimal pl-5 flex flex-col gap-1">
        <li>{t('Copia el código con el botón.')}</li>
        <li>{t('En Supabase: SQL Editor → New query → pégalo → Run.')}</li>
        <li>{t('Vuelve aquí y recarga la app.')}</li>
      </ol>
      <div className="flex gap-2 mt-3">
        <button className="btn btn-primary !min-h-10 text-sm" onClick={() => { void navigator.clipboard?.writeText(casaSql).then(() => setCopied(true)); }}>{copied ? t('¡Copiado!') : t('Copiar el código')}</button>
        <button className="btn btn-ghost !min-h-10 text-sm" onClick={() => location.reload()}>{t('Ya está, recargar')}</button>
      </div>
    </section>
  );
}

// ───────────────────────── Solo 10 minutos ─────────────────────────

function TenMinutes({ data, today, meId, onClose }: { data: HouseData; today: string; meId: string | null; onClose: () => void }) {
  const chores = (data.chores ?? []).filter((c) => !c.archived);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [endAt, setEndAt] = useState(() => Date.now() + 10 * 60_000);
  const [now, setNow] = useState(Date.now());
  const pick = quickPick(chores, today, isMineFn(data, today, meId), skip) ?? quickPick(chores, today, isMineFn(data, today, meId));
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const left = Math.max(0, endAt - now);
  useEffect(() => { if (left === 0) try { navigator.vibrate?.([200, 100, 200]); } catch { /* */ } }, [left === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  const pct = 1 - left / (10 * 60_000);
  const R = 110;
  const C = 2 * Math.PI * R;
  const by = meId ?? (pick ? ownerNow(data, pick, today) : undefined) ?? people(data)[0]?.id;
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 p-6 text-center" role="dialog" aria-modal="true" aria-label={t('Solo 10 minutos')}
      style={{ background: 'linear-gradient(180deg, var(--sage-soft), var(--bg))' }}>
      <button className="absolute top-4 right-4 w-11 h-11 rounded-full panel flex items-center justify-center" style={{ top: 'max(1rem, env(safe-area-inset-top))' }} aria-label={t('Parar')} onClick={onClose}><Icon name="x" size={20} /></button>
      <div className="eyebrow">{t('Solo 10 minutos')}</div>
      {pick ? (
        <>
          <div className="relative w-64 h-64">
            <svg viewBox="0 0 240 240" className="w-full h-full -rotate-90" aria-hidden>
              <circle cx="120" cy="120" r={R} fill="none" stroke="var(--line)" strokeWidth="12" />
              <circle cx="120" cy="120" r={R} fill="none" stroke="var(--sage)" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-5xl">{pick.icon ?? '🧹'}</span>
              <span className="display text-5xl font-black mono mt-1" aria-live="off">{left ? `${mm}:${String(ss).padStart(2, '0')}` : '0:00'}</span>
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold">{pick.title}</div>
            <div className="text-sm muted mt-1">{left ? t('Solo esto. Cuando suene, paras (o sigues si te has venido arriba).') : t('¡Tiempo! ¿La has terminado?')}</div>
          </div>
          <div className="flex flex-col gap-2 w-full max-w-xs">
            <button className="btn w-full" style={{ background: 'var(--sage)', color: 'var(--card)' }} disabled={!by} onClick={() => { if (by) doChore(data, pick, by, today); onClose(); }}>
              <Icon name="check" size={18} /> {t('¡Hecha! +{n} ⭐', { n: pointsToday(pick, today).points })}
            </button>
            <button className="btn btn-ghost w-full" onClick={() => { setSkip(new Set([...skip, pick.id])); setEndAt(Date.now() + 10 * 60_000); }}>{t('Dame otra')}</button>
            {!left && <button className="btn btn-ghost w-full" onClick={() => setEndAt(Date.now() + 10 * 60_000)}>{t('10 minutos más')}</button>}
          </div>
        </>
      ) : (
        <p className="text-lg font-bold">{t('No hay nada pendiente. ¡A descansar!')}</p>
      )}
    </div>
  );
}

// ───────────────────────── Nueva / editar ─────────────────────────

type FreqPreset = 'd1' | 'd2' | 'w1' | 'w2' | 'm1' | 'days' | 'custom' | 'once';
const PRESETS: { v: FreqPreset; label: string; f?: ChoreFreq }[] = [
  { v: 'd1', label: t('Cada día'), f: { type: 'days', n: 1 } },
  { v: 'd2', label: t('Cada {n} días', { n: 2 }), f: { type: 'days', n: 2 } },
  { v: 'w1', label: t('Cada semana'), f: { type: 'days', n: 7 } },
  { v: 'w2', label: t('Cada {n} semanas', { n: 2 }), f: { type: 'days', n: 14 } },
  { v: 'm1', label: t('Cada mes'), f: { type: 'months', n: 1 } },
  { v: 'days', label: t('Unos días concretos') },
  { v: 'custom', label: t('Otra…') },
  { v: 'once', label: t('Una vez'), f: { type: 'once' } },
];
function presetOf(f: ChoreFreq): FreqPreset {
  if (f.type === 'weekdays') return 'days';
  const p = PRESETS.find((x) => x.f && JSON.stringify(x.f) === JSON.stringify(f));
  return p?.v ?? 'custom';
}

const OWNER_INFO: Record<ChoreOwner, { label: string; hint: string }> = {
  fixed: { label: t('Siempre igual'), hint: t('La hace siempre la misma persona (o cualquiera, si no eliges a nadie).') },
  rotate: { label: t('Por turnos'), hint: t('Cada vez que se hace, le toca a la siguiente persona.') },
  sunday: { label: t('El domingo'), hint: t('Cada domingo os sale «Reparto de la semana» y elegís quién la hace (o la app reparte equilibrando puntos).') },
};

export function ChoreSheet({ open, chore, idea, data, today, meId, onClose }: { open: boolean; chore?: Chore; idea?: Partial<Chore>; data: HouseData; today: string; meId: string | null; onClose: () => void }) {
  const fam = people(data);
  const blank = (): Chore => ({
    id: uid('ch'), householdId: data.household.id, title: '', icon: '🧹', freq: { type: 'days', n: 7 }, owner: 'fixed',
    assigneeId: meId ?? undefined, effort: 2, startDate: today, history: [], ...idea,
    ...(idea?.shopping ? { items: [] } : {}),
  });
  const [d, setD] = useState<Chore>(blank);
  const [preset, setPreset] = useState<FreqPreset>('w1');
  const [unit, setUnit] = useState<'days' | 'weeks' | 'months'>('days');
  const [n, setN] = useState(3);
  const [lastKey, setLastKey] = useState<string | null>(null);
  // Lo que la persona ha tocado a mano: eso ya no lo cambia lo que se escriba en el nombre.
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (k: string) => setTouched((x) => new Set(x).add(k));
  const applyFreq = (f: ChoreFreq) => {
    setPreset(presetOf(f));
    if (f.type === 'months') { setUnit('months'); setN(f.n); }
    else if (f.type === 'days') { if (f.n % 7 === 0) { setUnit('weeks'); setN(f.n / 7); } else { setUnit('days'); setN(f.n); } }
  };
  const key = open ? (chore?.id ?? `new:${idea?.title ?? ''}`) : null;
  if (key !== lastKey) {
    setLastKey(key);
    if (open) {
      const x = chore ?? blank();
      setD(x);
      applyFreq(x.freq);
      setTouched(new Set(chore || idea ? ['icon', 'effort', 'shopping', 'freq', 'who'] : []));
    }
  }
  const set = (p: Partial<Chore>) => setD((x) => ({ ...x, ...p }));
  /** Al escribir el nombre de una tarea nueva: «basura cada 2 días Cristian» rellena sola la frecuencia, quién y el icono. */
  const onTitle = (title: string) => {
    if (chore) { set({ title }); return; }
    const p = parseChore(title, fam);
    const next: Partial<Chore> = { title };
    if (!touched.has('icon')) next.icon = p.icon;
    if (!touched.has('effort')) next.effort = p.effort;
    if (!touched.has('shopping')) { next.shopping = p.shopping; next.items = p.shopping ? d.items ?? [] : undefined; }
    if (p.said.freq || !touched.has('freq')) { next.freq = p.freq; applyFreq(p.freq); }
    if (p.said.who && p.owner) { next.owner = p.owner; next.assigneeId = p.assigneeId; next.candidates = p.candidates; }
    set(next);
  };
  const freq: ChoreFreq = preset === 'custom'
    ? (unit === 'months' ? { type: 'months', n: Math.max(1, n) } : { type: 'days', n: Math.max(1, n) * (unit === 'weeks' ? 7 : 1) })
    : preset === 'days' ? { type: 'weekdays', days: d.freq.type === 'weekdays' ? d.freq.days : [weekday(today)] }
    : PRESETS.find((p) => p.v === preset)!.f!;
  const valid = d.title.trim().length > 0 && (freq.type !== 'weekdays' || freq.days.length > 0);
  const save = () => {
    const title = chore ? d.title.trim() : parseChore(d.title, fam).title;
    const next: Chore = { ...d, title, freq, items: d.shopping ? d.items ?? [] : undefined };
    if (next.owner === 'rotate' && !next.assigneeId) next.assigneeId = (next.candidates?.length ? next.candidates : fam.map((p) => p.id))[0];
    upsert<Chore>('chores', next);
    showToast(chore ? t('Guardado') : t('«{title}» añadida', { title: next.title }));
    onClose();
  };
  const toggleCandidate = (id: string) => {
    const cur = d.candidates?.length ? d.candidates : fam.map((p) => p.id);
    const nextC = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    set({ candidates: nextC.length === fam.length ? undefined : nextC, ...(d.owner === 'rotate' && d.assigneeId === id && !nextC.includes(id) ? { assigneeId: nextC[0] } : {}) });
  };
  const pool = d.candidates?.length ? d.candidates : fam.map((p) => p.id);

  return (
    <Sheet open={open} onClose={onClose} title={chore ? t('Tarea de casa') : t('Nueva tarea de casa')}>
      <Field label={t('¿Qué hay que hacer?')} hint={chore ? undefined : t('Puedes decirlo todo de una vez: «basura cada 2 días, {name}».', { name: exampleName(data, meId) })}>
        <div className="flex gap-2">
          <input className="field !min-h-12 text-[17px] font-semibold flex-1" value={d.title} placeholder={t('Poner la lavadora')} autoFocus={!chore && !idea}
            onChange={(e) => onTitle(e.target.value)} />
          <MicButton value={d.title} onText={onTitle} />
        </div>
      </Field>
      <div className="mb-3"><IconPicker value={d.icon} options={ICONS} onChange={(icon) => { touch('icon'); set({ icon }); }} /></div>

      <Field label={t('¿Cada cuánto?')}>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => <button type="button" key={p.v} className="chip" aria-pressed={preset === p.v} onClick={() => { touch('freq'); setPreset(p.v); }}>{p.label}</button>)}
        </div>
      </Field>
      {preset === 'days' && (
        <div className="mb-3 -mt-1">
          <WeekdayPicker value={d.freq.type === 'weekdays' ? d.freq.days : [weekday(today)]} onChange={(days) => set({ freq: { type: 'weekdays', days } })} />
        </div>
      )}
      {preset === 'custom' && (
        <div className="flex items-center gap-2 mb-3 -mt-1">
          <span className="font-semibold">{t('Cada')}</span>
          <input type="number" inputMode="numeric" min={1} max={365} className="field !w-20 text-center" value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
          <select className="field !w-auto" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
            <option value="days">{t('días')}</option><option value="weeks">{t('semanas')}</option><option value="months">{t('meses')}</option>
          </select>
        </div>
      )}

      <Field label={t('¿Quién se encarga?')}>
        <Segmented value={d.owner} onChange={(owner) => { touch('who'); set({ owner }); }} options={(Object.keys(OWNER_INFO) as ChoreOwner[]).map((k) => ({ value: k, label: OWNER_INFO[k].label }))} />
        <span className="block text-xs muted -mt-1 mb-2">{OWNER_INFO[d.owner].hint}</span>
        {d.owner === 'fixed' ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!d.assigneeId} onClick={() => set({ assigneeId: undefined })}>{t('Cualquiera')}</button>
            {fam.map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={d.assigneeId === m.id} onClick={() => set({ assigneeId: m.id })}><Avatar member={m} size={26} /> {m.name}</button>)}
          </div>
        ) : (
          <>
            <span className="block text-xs font-bold mb-1">{t('Entre quiénes')}</span>
            <div className="flex flex-wrap gap-2">
              {fam.map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={pool.includes(m.id)} onClick={() => toggleCandidate(m.id)}><Avatar member={m} size={26} /> {m.name}</button>)}
            </div>
            {d.owner === 'rotate' && pool.length > 1 && (
              <>
                <span className="block text-xs font-bold mt-3 mb-1">{t('Ahora le toca a')}</span>
                <div className="flex flex-wrap gap-2">
                  {fam.filter((m) => pool.includes(m.id)).map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={(d.assigneeId ?? pool[0]) === m.id} onClick={() => set({ assigneeId: m.id })}><Avatar member={m} size={26} /> {m.name}</button>)}
                </div>
              </>
            )}
          </>
        )}
      </Field>

      <details className="mb-2 group" open={!!chore}>
        <summary className="cursor-pointer list-none font-semibold text-sm py-2 flex items-center gap-1">
          <Icon name="down" size={16} className="group-open:rotate-180 transition-transform" /> {t('Más opciones')}
          <span className="muted font-normal">· {EFFORT_LABEL[d.effort]}{d.shopping ? ' · 🛒' : ''}</span>
        </summary>
        <Field label={t('¿Cuánto cuesta?')} hint={t('Lo más pesado da más estrellas. Hacerla el día que toca (o antes) suma +5.')}>
          <div className="flex gap-2">
            {([1, 2, 3] as const).map((e) => (
              <button type="button" key={e} className="chip flex-1 justify-center" aria-pressed={d.effort === e} onClick={() => { touch('effort'); set({ effort: e }); }}>
                {EFFORT_LABEL[e]} · +{e * 10}
              </button>
            ))}
          </div>
        </Field>

        <Toggle checked={!!d.shopping} onChange={(shopping) => { touch('shopping'); set({ shopping, items: shopping ? d.items ?? [] : d.items }); }} label={t('🛒 Es una compra')} hint={t('Lleva su propia lista: apuntáis lo que falta y al ir a comprar lo vais tachando.')} />

        <Field label={d.lastDone ? t('Última vez') : t('Primera vez')}>
          <input type="date" className="field" value={d.lastDone ?? d.startDate} max={d.lastDone ? today : undefined}
            onChange={(e) => e.target.value && set(d.lastDone ? { lastDone: e.target.value } : { startDate: e.target.value })} />
        </Field>
      </details>

      <button className="btn btn-primary w-full mt-2" disabled={!valid} onClick={save}>{chore ? t('Guardar') : t('Añadir')}</button>

      {chore && (
        <>
          <div className="mt-5">
            <div className="eyebrow mb-2">{t('¿Ya está hecha? ¿Quién la ha hecho?')}</div>
            <div className="flex flex-wrap gap-2">
              {fam.map((m) => <button key={m.id} className="chip !pl-1" onClick={() => { doChore(data, chore, m.id, today); onClose(); }}><Avatar member={m} size={26} /> {m.name}</button>)}
            </div>
          </div>
          {chore.history.length > 0 && (
            <div className="mt-5">
              <div className="eyebrow mb-1">{t('Últimas veces')}</div>
              <ul className="text-sm flex flex-col gap-0.5">
                {chore.history.slice(-5).reverse().map((h, i) => (
                  <li key={i} className="flex justify-between"><span>{h.date.split('-').reverse().slice(0, 2).join('/')} · {data.members.find((m) => m.id === h.by)?.name ?? '—'}</span><span className="muted">+{h.points} ⭐</span></li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-2 mt-5">
            <button className="btn btn-ghost flex-1" onClick={() => { upsert<Chore>('chores', { ...chore, archived: true }); showToast(t('«{title}» en pausa', { title: chore.title }), () => upsert<Chore>('chores', chore)); onClose(); }}>{t('Pausar')}</button>
            <ConfirmButton className="btn btn-danger flex-1" confirmLabel={t('¿Seguro? Toca otra vez')} onConfirm={() => { remove('chores', chore.id); onClose(); }}>{t('Borrar')}</ConfirmButton>
          </div>
        </>
      )}
    </Sheet>
  );
}

// ───────────────────────── La compra ─────────────────────────

/** «leche, huevos y pan» → tres cosas nuevas (sin repetir lo que ya está). */
export function addToList(c: Chore, raw: string, meId: string | null) {
  const items = c.items ?? [];
  const names = raw.split(new RegExp(`,|\\n|\\s(?:y|and|og|e)\\s`, 'i')).map((s) => s.trim()).filter(Boolean);
  const known = new Set(items.map((i) => i.name.toLowerCase()));
  const fresh = names.filter((x) => !known.has(x.toLowerCase())).map((name) => ({ id: uid('it'), name: name[0].toUpperCase() + name.slice(1), checked: false, by: meId ?? undefined }));
  if (fresh.length) upsert<Chore>('chores', { ...c, items: [...items, ...fresh] });
  return fresh.length;
}

function ShopSheet({ choreId, data, today, meId, onClose, onEdit }: { choreId: string | null; data: HouseData; today: string; meId: string | null; onClose: () => void; onEdit: (c: Chore) => void }) {
  const c = (data.chores ?? []).find((x) => x.id === choreId);
  const [text, setText] = useState('');
  if (!c) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const items = c.items ?? [];
  const save = (next: Chore['items']) => upsert<Chore>('chores', { ...c, items: next });
  const got = items.filter((i) => i.checked).length;
  const owner = ownerNow(data, c, today);
  const by = meId ?? owner ?? people(data)[0]?.id;
  const usual = usualMissing(c);
  return (
    <Sheet open onClose={onClose} title={`${c.icon ?? '🛒'} ${c.title}`}>
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { addToList(c, text, meId); setText(''); } }}>
        <input className="field flex-1" value={text} placeholder={t('Leche, huevos y pan')} onChange={(e) => setText(e.target.value)} aria-label={t('Añadir a la lista')} />
        <MicButton value={text} onText={setText} />
        <button className="btn btn-primary !px-3" aria-label={t('Añadir')} disabled={!text.trim()}><Icon name="plus" size={20} /></button>
      </form>
      {usual.length > 0 && (
        <div className="mb-3">
          <div className="eyebrow mb-1.5">{t('Lo de siempre (toca para apuntar)')}</div>
          <div className="flex flex-wrap gap-1.5">
            {usual.map((u) => <button key={u} className="chip !min-h-9 text-sm" onClick={() => addToList(c, u, meId)}>+ {u}</button>)}
          </div>
        </div>
      )}
      {items.length === 0 ? (
        <p className="panel p-5 text-center muted">{t('La lista está vacía. Apunta lo que falte en casa: se puede decir de corrido, «leche, huevos y pan».')}</p>
      ) : (
        <ul className="card divide-y line mb-3">
          {[...items].sort((a, b) => Number(a.checked) - Number(b.checked)).map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-3 py-2 line">
              <button className="check-ring !w-9 !h-9" aria-pressed={i.checked} aria-label={i.checked ? t('Desmarcar {name}', { name: i.name }) : t('Ya tengo {name}', { name: i.name })}
                onClick={() => save(items.map((x) => (x.id === i.id ? { ...x, checked: !x.checked } : x)))}>
                <Icon name="check" size={16} strokeWidth={2.6} />
              </button>
              <span className={`flex-1 min-w-0 font-semibold ${i.checked ? 'line-through muted' : ''}`}>{i.name}</span>
              <button className="w-9 h-9 flex items-center justify-center muted" aria-label={t('Quitar {name}', { name: i.name })} onClick={() => save(items.filter((x) => x.id !== i.id))}><Icon name="x" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn btn-primary w-full" disabled={!by} onClick={() => { if (by) doChore(data, c, by, today); onClose(); }}>
        <Icon name="check" size={18} /> {t('Compra hecha · +{n} ⭐', { n: pointsToday(c, today).points })}
      </button>
      <p className="text-xs muted text-center mt-2">{got ? t('Lo tachado ({n}) sale de la lista; lo demás se queda para la próxima.', { n: got }) : t('Ve tachando lo que metes en el carro.')}</p>
      <button className="text-sm underline muted w-full mt-3" onClick={() => onEdit(c)}>{t('Cambiar cada cuánto o quién la hace')}</button>
    </Sheet>
  );
}

/** En «Ahora»: apuntar en la compra sin entrar en Casa. */
export function QuickShop({ data, meId }: { data: HouseData; meId: string | null }) {
  const lists = (data.chores ?? []).filter((c) => c.shopping && !c.archived);
  const [id, setId] = useState<string | undefined>();
  const [text, setText] = useState('');
  const c = lists.find((x) => x.id === id) ?? lists[0];
  if (!c) return null;
  const n = c.items?.filter((i) => !i.checked).length ?? 0;
  return (
    <section className="card p-3">
      <form className="flex gap-2 items-center" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { const k = addToList(c, text, meId); setText(''); if (k) showToast(t('Apuntado en «{title}»', { title: c.title })); } }}>
        <span className="text-xl" aria-hidden>🛒</span>
        <input className="field flex-1 !min-h-10" value={text} placeholder={t('Apuntar en la compra…')} onChange={(e) => setText(e.target.value)} aria-label={t('Apuntar en la compra')} />
        <MicButton value={text} onText={setText} />
        <button className="btn btn-soft !min-h-10 !px-3" disabled={!text.trim()} aria-label={t('Añadir')}><Icon name="plus" size={18} /></button>
      </form>
      <div className="flex items-center gap-1.5 mt-2 flex-wrap text-xs muted">
        {lists.length > 1 ? lists.map((l) => <button key={l.id} className="chip !min-h-7 text-xs" aria-pressed={l.id === c.id} onClick={() => setId(l.id)}>{l.icon} {l.title}</button>)
          : <span>{c.title} · {t('{n} por comprar', { n })}</span>}
      </div>
    </section>
  );
}

// ───────────────────────── Reparto ─────────────────────────

export function SplitList({ weekStart, data }: { weekStart: string; data: HouseData }) {
  const fam = people(data);
  const all = (data.chores ?? []).filter((c) => !c.archived);
  const sunday = all.filter((c) => c.owner === 'sunday' && ((dueState(c, weekStart).due ?? '9999') <= addDays(weekStart, 6) || c.weekPicks?.[weekStart]));
  const load = new Map(fam.map((m) => [m.id, 0]));
  for (const c of all) {
    const who = c.owner === 'sunday' ? c.weekPicks?.[weekStart] : c.assigneeId;
    if (who && load.has(who)) load.set(who, load.get(who)! + pointsFor(c));
  }
  const pick = (c: Chore, id: string | undefined) => {
    const weekPicks = { ...(c.weekPicks ?? {}) };
    if (id) weekPicks[weekStart] = id; else delete weekPicks[weekStart];
    upsert<Chore>('chores', { ...c, weekPicks });
  };
  const auto = () => {
    const free = sunday.filter((c) => !c.weekPicks?.[weekStart]);
    const plan = autoDistribute(free, fam.map((m) => m.id), weekStart, all.filter((c) => !free.includes(c)));
    for (const c of free) if (plan[c.id]) pick(c, plan[c.id]);
  };
  if (!sunday.length) return <p className="panel p-4 text-sm">{t('No hay tareas para repartir: todas tienen dueño fijo o van por turnos. ✓')}</p>;
  return (
    <div>
      <p className="text-sm muted mb-3">{t('Toca quién hace cada tarea. Si no os decidís, que reparta la app: lo equilibra por estrellas.')}</p>
      <div className="flex flex-wrap gap-2 mb-3">
        {fam.map((m) => <span key={m.id} className="chip !pl-1 !min-h-9 text-sm"><Avatar member={m} size={24} /> {m.name} · {load.get(m.id)} ⭐</span>)}
      </div>
      <ul className="flex flex-col gap-3 mb-3">
        {sunday.map((c) => (
          <li key={c.id} className="card p-3">
            <div className="font-bold mb-2">{c.icon} {c.title} <span className="text-xs muted font-semibold">· {freqLabel(c.freq)} · +{pointsFor(c)}</span></div>
            <div className="flex flex-wrap gap-2">
              {fam.filter((m) => !c.candidates?.length || c.candidates.includes(m.id)).map((m) => (
                <button key={m.id} className="chip !pl-1" aria-pressed={c.weekPicks?.[weekStart] === m.id} onClick={() => pick(c, c.weekPicks?.[weekStart] === m.id ? undefined : m.id)}>
                  <Avatar member={m} size={26} /> {m.name}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {sunday.some((c) => !c.weekPicks?.[weekStart]) && <button className="btn btn-soft w-full" onClick={auto}>✨ {t('Que reparta la app')}</button>}
    </div>
  );
}

// ───────────────────────── Premios ─────────────────────────

function Rewards({ data, meId, today, disabled, onEdit, onNew }: { data: HouseData; meId: string | null; today: string; disabled?: boolean; onEdit: (r: Reward) => void; onNew: (idea?: Partial<Reward>) => void }) {
  const rewards = data.rewards ?? [];
  const balance = meId ? scoreFor(data, meId, today, ws(data)).balance : 0;
  const redeem = (r: Reward) => {
    if (!meId) return;
    upsert<Reward>('rewards', { ...r, redeemed: [...(r.redeemed ?? []), { by: meId, date: today, cost: r.cost }] });
    celebrate({ title: t('¡A disfrutar: {r}!', { r: `${r.icon ?? '🎁'} ${r.title}` }), sub: t('Te quedan {n} ⭐', { n: balance - r.cost }), big: true });
    showToast(t('Canjeado: {title}', { title: r.title }), () => upsert<Reward>('rewards', r));
  };
  const visible = rewards.filter((r) => !r.forMember || r.forMember === meId);
  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-lg font-extrabold">🎁 {t('Premios')}</h3>
        <button className="text-sm font-bold" style={{ color: 'var(--brand)' }} disabled={disabled} onClick={() => onNew()}>+ {t('Premio')}</button>
      </div>
      {visible.length === 0 ? (
        <div className="panel p-4">
          <p className="text-sm mb-3">{t('Poned premios que os apetezcan de verdad. Las estrellas se canjean por ellos (y no bajan de nivel).')}</p>
          <div className="flex flex-wrap gap-2">
            {REWARD_IDEAS.map((i) => <button key={i.title} className="chip" disabled={disabled} onClick={() => onNew(i)}>{i.icon} {i.title} · {i.cost}</button>)}
          </div>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {visible.map((r) => {
            const pct = Math.min(100, Math.round((balance / r.cost) * 100));
            const ok = meId && canRedeem(r, meId, balance);
            const mineCount = (r.redeemed ?? []).filter((x) => x.by === meId).length;
            return (
              <li key={r.id} className="card p-3 flex flex-col gap-2">
                <button className="text-left" onClick={() => onEdit(r)}>
                  <span className="text-3xl block">{r.icon ?? '🎁'}</span>
                  <span className="block font-bold leading-snug mt-1">{r.title}</span>
                  <span className="block text-xs muted">{r.cost} ⭐{mineCount ? ` · ${t('canjeado {n}×', { n: mineCount })}` : ''}</span>
                </button>
                <div className="bar"><span style={{ width: `${pct}%`, background: ok ? 'var(--sage)' : undefined }} /></div>
                {ok ? (
                  <ConfirmButton className="btn btn-primary !min-h-9 text-sm" confirmLabel={t('¿Canjear? Toca otra vez')} onConfirm={() => redeem(r)}>{t('Canjear')}</ConfirmButton>
                ) : (
                  <span className="text-xs muted text-center">{t('Te faltan {n} ⭐', { n: r.cost - balance })}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RewardSheet({ open, reward, idea, data, onClose }: { open: boolean; reward?: Reward; idea?: Partial<Reward>; data: HouseData; onClose: () => void }) {
  const fam = people(data);
  const blank = (): Reward => ({ id: uid('rw'), householdId: data.household.id, title: '', icon: '🎁', cost: 100, redeemed: [], ...idea });
  const [d, setD] = useState<Reward>(blank);
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = open ? (reward?.id ?? `new:${idea?.title ?? ''}`) : null;
  if (key !== lastKey) { setLastKey(key); if (open) setD(reward ?? blank()); }
  const set = (p: Partial<Reward>) => setD((x) => ({ ...x, ...p }));
  return (
    <Sheet open={open} onClose={onClose} title={reward ? t('Premio') : t('Nuevo premio')}>
      <Field label={t('Premio')}><input className="field !min-h-12 font-semibold" value={d.title} placeholder={t('Elijo la cena del viernes')} onChange={(e) => set({ title: e.target.value })} /></Field>
      <div className="mb-3"><IconPicker value={d.icon} options={['🎁', '🍿', '🍕', '🍦', '😎', '🛋️', '🎮', '📚', '🎬', '💆', '🌳', '💶']} onChange={(icon) => set({ icon })} /></div>
      <Field label={t('Cuesta')} hint={t('Como referencia: una tarea normal da 20 ⭐.')}>
        <div className="flex flex-wrap gap-2">
          {[50, 100, 150, 200, 300, 500].map((c) => <button type="button" key={c} className="chip" aria-pressed={d.cost === c} onClick={() => set({ cost: c })}>{c} ⭐</button>)}
        </div>
      </Field>
      {fam.length > 1 && (
        <Field label={t('¿Para quién?')}>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!d.forMember} onClick={() => set({ forMember: undefined })}>{t('Para cualquiera')}</button>
            {fam.map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={d.forMember === m.id} onClick={() => set({ forMember: m.id })}><Avatar member={m} size={26} /> {m.name}</button>)}
          </div>
        </Field>
      )}
      <button className="btn btn-primary w-full mt-2" disabled={!d.title.trim()} onClick={() => { upsert<Reward>('rewards', { ...d, title: d.title.trim() }); onClose(); }}>{reward ? t('Guardar') : t('Añadir premio')}</button>
      {reward && <ConfirmButton className="btn btn-danger w-full mt-3" confirmLabel={t('¿Seguro? Toca otra vez')} onConfirm={() => { remove('rewards', reward.id); onClose(); }}>{t('Borrar premio')}</ConfirmButton>}
    </Sheet>
  );
}

// ───────────────────────── En «Ahora» ─────────────────────────

/** Lo de casa que me toca hoy, con la casilla a mano. */
export function HomeTodayCard({ data, today, meId, onMore }: { data: HouseData; today: string; meId: string; onMore: () => void }) {
  const mine = isMineFn(data, today, meId);
  const list = (data.chores ?? []).filter((c) => {
    if (c.archived) return false;
    const s = dueState(c, today).state;
    return (s === 'late' || s === 'today') && mine(c);
  });
  if (!list.length) return null;
  const byId = new Map(data.members.map((m) => [m.id, m]));
  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="eyebrow">🏠 {t('En casa hoy')} · {list.reduce((s, c) => s + pointsToday(c, today).points, 0)} ⭐</h3>
        <button className="text-sm font-bold" style={{ color: 'var(--brand)' }} onClick={onMore}>{t('Ver Casa')}</button>
      </div>
      <ul className="card divide-y line">
        {list.slice(0, 4).map((c) => <ChoreRow key={c.id} c={c} data={data} today={today} meId={meId} byId={byId} onOpen={onMore} />)}
      </ul>
      {list.length > 4 && <p className="text-xs muted mt-1">{t('Y {n} más en Casa.', { n: list.length - 4 })}</p>}
    </section>
  );
}
