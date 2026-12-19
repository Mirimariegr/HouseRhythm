import { useMemo, useState } from 'react';
import type { Chore, ChoreFreq, ChoreOwner, HouseData, Member, Reward } from '../core/model';
import {
  autoDistribute, canRedeem, CHORE_IDEAS, completeChore, dueLabel, dueState, EFFORT_LABEL, freqLabel, ownerOf, pointsFor, REWARD_IDEAS, scoreFor, toDistribute,
  type DueState,
} from '../core/chores';
import { addDays, startOfWeek, weekday } from '../core/time';
import { uid } from '../core/ids';
import { remove, showToast, upsert } from '../store';
import { Avatar, ConfirmButton, Field, IconPicker, Segmented, Sheet, Toggle, WeekdayPicker } from './controls';
import { Casi, Icon } from './icons';
import { MicButton } from './Voice';
import { celebrate } from './Celebrate';
import casaSql from '../../supabase/migrations/0008_casa.sql?raw';

const ICONS = ['🧹', '🍽️', '🧺', '👕', '🗑️', '🛁', '🛏️', '🪣', '🧽', '🪴', '🛒', '🐶', '🐱', '🍳', '🧊', '🚗', '📦', '💡', '🧸', '📬'];

export const people = (data: HouseData) => data.members.filter((m) => m.kind === 'person').sort((a, b) => a.order - b.order);
const ws = (data: HouseData) => data.household.weekStartsOn ?? 1;

/** Quién la tiene asignada ahora (si lleva retraso, cuenta la semana actual). */
function ownerNow(data: HouseData, c: Chore, today: string) {
  const s = dueState(c, today);
  return ownerOf(c, s.due && s.due > today ? s.due : today, ws(data));
}

/** Marcar hecha: suma puntos, celebra y deja deshacer. */
export function doChore(data: HouseData, c: Chore, by: string, today: string) {
  const before = scoreFor(data, by, today, ws(data));
  const next = completeChore(c, by, today, people(data));
  upsert<Chore>('chores', next);
  const after = scoreFor({ ...data, chores: (data.chores ?? []).map((x) => (x.id === c.id ? next : x)) }, by, today, ws(data));
  const unlocked = (data.rewards ?? []).find((r) => !canRedeem(r, by, before.balance) && canRedeem(r, by, after.balance));
  const name = data.members.find((m) => m.id === by)?.name;
  if (after.level.n > before.level.n) celebrate({ points: pointsFor(c), title: `¡Nivel ${after.level.n}: ${after.level.name}!`, sub: `${name ?? ''} sube de nivel`.trim(), big: true });
  else if (unlocked) celebrate({ points: pointsFor(c), title: `¡Ya puedes canjear ${unlocked.icon ?? '🎁'} ${unlocked.title}!`, big: true });
  else celebrate({ points: pointsFor(c), title: c.shopping ? '¡Compra hecha!' : '¡Hecho!', sub: after.streak >= 2 ? `🔥 ${after.streak} días seguidos` : name && by !== c.assigneeId ? `Para ${name}` : undefined });
  showToast(`${c.icon ?? '✅'} «${c.title}» hecha`, () => upsert<Chore>('chores', c));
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
  const missing = data.missing?.includes('chores') || data.missing?.includes('rewards');

  // Domingo: se reparte la semana que empieza mañana. Otro día: lo que quede de esta.
  const isSunday = weekday(today) === 0;
  const thisWeek = startOfWeek(today, ws(data));
  const splitWeek = isSunday && ws(data) === 1 ? addDays(today, 1) : thisWeek;
  const pendingSplit = toDistribute(chores, splitWeek);

  const mine = (c: Chore) => {
    const o = ownerNow(data, c, today);
    return !o || o === meId;
  };
  const shown = chores.filter((c) => who === 'all' || mine(c));
  const groups: Record<DueState, Chore[]> = { late: [], today: [], week: [], later: [], finished: [] };
  for (const c of shown) groups[dueState(c, today).state].push(c);
  const byDue = (a: Chore, b: Chore) => (dueState(a, today).due ?? '').localeCompare(dueState(b, today).due ?? '');
  Object.values(groups).forEach((g) => g.sort(byDue));
  const nowList = [...groups.late, ...groups.today];
  const doneToday = shown.filter((c) => c.lastDone === today);

  const add = (idea?: Partial<Chore>) => setEdit({ open: true, idea });

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start lg:gap-8 pb-6">
      <div className="flex flex-col gap-4 lg:sticky lg:top-16">
        {missing && <SetupCard />}
        {meId && <ScoreCard data={data} meId={meId} today={today} />}
        <FamilyWeek data={data} today={today} />
        {pendingSplit.length > 0 && !missing && (
          <button className="rounded-[1.4rem] p-4 text-left flex items-center gap-3" style={{ background: 'var(--sun-soft)' }} onClick={() => setSplit(splitWeek)}>
            <span className="text-3xl">🗓️</span>
            <span className="flex-1 min-w-0">
              <span className="block font-extrabold">Reparto {isSunday ? 'del domingo' : 'de la semana'}</span>
              <span className="block text-sm">{pendingSplit.length} {pendingSplit.length === 1 ? 'tarea está' : 'tareas están'} sin dueño {splitWeek === thisWeek ? 'esta semana' : 'la semana que viene'}. Elegid quién hace qué.</span>
            </span>
            <Icon name="right" size={18} />
          </button>
        )}
        <button className="btn btn-primary w-full" disabled={missing} onClick={() => add()}><Icon name="plus" size={18} /> Nueva tarea de casa</button>
      </div>

      <div className="flex flex-col gap-4 min-w-0">
        {chores.length === 0 ? (
          <Ideas onPick={add} disabled={missing} />
        ) : (
          <>
            {fam.length > 1 && meId && (
              <Segmented value={who} onChange={setWho} options={[{ value: 'me', label: 'Las mías' }, { value: 'all', label: 'Toda la casa' }]} />
            )}
            <section>
              <div className="flex items-baseline justify-between mb-2">
                <h3 className="text-lg font-extrabold">Toca hoy</h3>
                {nowList.length > 0 && <span className="text-sm muted">{nowList.reduce((s, c) => s + pointsFor(c), 0)} ⭐ en juego</span>}
              </div>
              {nowList.length === 0 ? (
                <div className="card p-5 flex items-center gap-3">
                  <Casi size={48} />
                  <div>
                    <div className="font-extrabold">{doneToday.length ? '¡Todo hecho por hoy!' : 'Hoy no toca nada'}</div>
                    <div className="text-sm muted">{doneToday.length ? `${doneToday.length} hecha${doneToday.length > 1 ? 's' : ''}. A descansar.` : 'Si te apetece, adelanta algo de abajo: también suma.'}</div>
                  </div>
                </div>
              ) : (
                <ul className="card divide-y line">
                  {nowList.map((c) => <ChoreRow key={c.id} c={c} data={data} today={today} meId={meId} byId={byId} onOpen={() => (c.shopping ? setShopId(c.id) : setEdit({ open: true, chore: c }))} />)}
                </ul>
              )}
            </section>
            {groups.week.length > 0 && (
              <section>
                <h3 className="text-lg font-extrabold mb-2">Esta semana</h3>
                <ul className="card divide-y line">
                  {groups.week.map((c) => <ChoreRow key={c.id} c={c} data={data} today={today} meId={meId} byId={byId} onOpen={() => (c.shopping ? setShopId(c.id) : setEdit({ open: true, chore: c }))} />)}
                </ul>
              </section>
            )}
            {groups.later.length > 0 && (
              <section>
                <button className="flex items-center justify-between w-full mb-2" onClick={() => setLater(!later)} aria-expanded={later}>
                  <h3 className="text-lg font-extrabold">Más adelante <span className="text-sm muted font-semibold">· {groups.later.length}</span></h3>
                  <Icon name="down" size={18} className={later ? 'rotate-180' : ''} />
                </button>
                {later && (
                  <ul className="card divide-y line">
                    {groups.later.map((c) => <ChoreRow key={c.id} c={c} data={data} today={today} meId={meId} byId={byId} onOpen={() => (c.shopping ? setShopId(c.id) : setEdit({ open: true, chore: c }))} />)}
                  </ul>
                )}
              </section>
            )}
            {who === 'me' && shown.length < chores.length && (
              <p className="text-sm muted text-center">Hay {chores.length - shown.length} tarea{chores.length - shown.length > 1 ? 's' : ''} de otras personas. <button className="underline font-semibold" onClick={() => setWho('all')}>Ver toda la casa</button></p>
            )}
          </>
        )}
        <Rewards data={data} meId={meId} today={today} disabled={missing} onEdit={(r) => setReward({ open: true, reward: r })} onNew={(idea) => setReward({ open: true, idea })} />
      </div>

      <ChoreSheet open={edit.open} chore={edit.chore} idea={edit.idea} data={data} today={today} meId={meId} onClose={() => setEdit({ open: false })} />
      <ShopSheet choreId={shopId} data={data} today={today} meId={meId} onClose={() => setShopId(null)} onEdit={(c) => { setShopId(null); setEdit({ open: true, chore: c }); }} />
      <SplitSheet weekStart={split} data={data} onClose={() => setSplit(null)} />
      <RewardSheet open={reward.open} reward={reward.reward} idea={reward.idea} data={data} onClose={() => setReward({ open: false })} />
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
  const whoLabel = m ? m.name : c.owner === 'sunday' ? 'Sin repartir' : 'Cualquiera';
  return (
    <li className="flex items-center gap-3 p-3 line">
      <button className="check-ring" aria-pressed={doneNow} aria-label={`Marcar «${c.title}» como hecha`} disabled={!by}
        onClick={() => (c.shopping && toBuy > 0 && !c.items?.some((i) => i.checked) ? onOpen() : by && doChore(data, c, by, today))}>
        <Icon name="check" size={20} strokeWidth={2.6} />
      </button>
      <button className="flex-1 min-w-0 text-left" onClick={onOpen}>
        <span className="block font-bold leading-snug">{c.icon} {c.title}</span>
        <span className="block text-xs muted mt-0.5">
          <span className="font-bold" style={{ color: s.state === 'late' ? 'var(--warn)' : s.state === 'today' ? 'var(--brand)' : undefined }}>{dueLabel(s)}</span>
          {' · '}{freqLabel(c.freq)}{' · '}{whoLabel}{c.owner === 'rotate' ? ' (turnos)' : ''}
          {c.shopping && <> · <b>🛒 {toBuy ? `${toBuy} por comprar` : 'lista vacía'}</b></>}
        </span>
      </button>
      <span className="text-xs font-extrabold px-2 py-1 rounded-full shrink-0" style={{ background: 'var(--sun-soft)', color: 'var(--on-sun)' }}>+{pointsFor(c)}</span>
      {m && <Avatar member={m} size={28} />}
    </li>
  );
}

function ScoreCard({ data, meId, today }: { data: HouseData; meId: string; today: string }) {
  const s = scoreFor(data, meId, today, ws(data));
  const pct = Math.round(((s.earned - s.level.from) / (s.level.to - s.level.from)) * 100);
  return (
    <section className="card p-4">
      <div className="flex items-center gap-3">
        <Casi size={52} />
        <div className="flex-1 min-w-0">
          <div className="eyebrow">Nivel {s.level.n}</div>
          <div className="text-xl font-extrabold leading-tight">{s.level.name}</div>
        </div>
        <div className="text-right">
          <div className="display text-3xl font-black leading-none" style={{ color: 'var(--brand)' }}>{s.balance}</div>
          <div className="text-xs muted font-bold">⭐ para premios</div>
        </div>
      </div>
      <div className="bar mt-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Hacia el siguiente nivel"><span style={{ width: `${pct}%` }} /></div>
      <div className="flex items-center justify-between gap-2 mt-2 text-xs muted">
        <span>{s.level.to - s.earned} ⭐ para el nivel {s.level.n + 1}</span>
        <span>Esta semana: <b style={{ color: 'var(--ink)' }}>{s.weekCount}</b> hechas · <b style={{ color: 'var(--ink)' }}>{s.week}</b> ⭐</span>
      </div>
      {s.streak >= 2 && <div className="mt-3"><span className="sticker text-xs">🔥 {s.streak} días seguidos</span></div>}
    </section>
  );
}

/** Entre todos: cuánto lleva cada uno esta semana. Sin ranking: suma para la casa. */
function FamilyWeek({ data, today }: { data: HouseData; today: string }) {
  const fam = people(data);
  if (fam.length < 2) return null;
  const rows = fam.map((m) => ({ m, s: scoreFor(data, m.id, today, ws(data)) }));
  const total = rows.reduce((a, r) => a + r.s.weekCount, 0);
  if (!(data.chores ?? []).length) return null;
  return (
    <section className="panel p-3">
      <div className="text-sm font-bold mb-2">🏠 Entre todos, esta semana: {total} tarea{total === 1 ? '' : 's'}</div>
      <div className="flex flex-wrap gap-2">
        {rows.map(({ m, s }) => (
          <span key={m.id} className="chip !pl-1 !min-h-9 text-sm"><Avatar member={m} size={24} /> {m.name} · {s.week} ⭐</span>
        ))}
      </div>
    </section>
  );
}

function Ideas({ onPick, disabled }: { onPick: (idea?: Partial<Chore>) => void; disabled?: boolean }) {
  return (
    <section className="card p-5">
      <div className="flex items-center gap-3 mb-3">
        <Casi size={56} />
        <div>
          <h3 className="text-xl font-extrabold leading-tight">Las tareas de casa, sin discutir</h3>
          <p className="text-sm muted">Cada tarea dice cada cuánto toca y quién la hace. Al hacerla ganas ⭐ para canjear premios.</p>
        </div>
      </div>
      <div className="eyebrow mb-2">Empieza con alguna (toca para ajustarla)</div>
      <div className="flex flex-wrap gap-2">
        {CHORE_IDEAS.map((i) => (
          <button key={i.title} className="chip" disabled={disabled} onClick={() => onPick(i)}>{i.icon} {i.title}</button>
        ))}
      </div>
    </section>
  );
}

function SetupCard() {
  const [copied, setCopied] = useState(false);
  return (
    <section className="rounded-[1.4rem] p-4 warn-bg">
      <h3 className="font-extrabold">Falta un paso (solo una vez)</h3>
      <p className="text-sm mt-1">Para guardar las tareas de casa y los premios, la base de datos necesita dos tablas nuevas.</p>
      <ol className="text-sm mt-2 list-decimal pl-5 flex flex-col gap-1">
        <li>Copia el código con el botón.</li>
        <li>En Supabase: <b>SQL Editor</b> → <b>New query</b> → pégalo → <b>Run</b>.</li>
        <li>Vuelve aquí y recarga la app.</li>
      </ol>
      <div className="flex gap-2 mt-3">
        <button className="btn btn-primary !min-h-10 text-sm" onClick={() => { void navigator.clipboard?.writeText(casaSql).then(() => setCopied(true)); }}>{copied ? '¡Copiado!' : 'Copiar el código'}</button>
        <button className="btn btn-ghost !min-h-10 text-sm" onClick={() => location.reload()}>Ya está, recargar</button>
      </div>
    </section>
  );
}

// ───────────────────────── Nueva / editar ─────────────────────────

type FreqPreset = 'd1' | 'd2' | 'w1' | 'w2' | 'm1' | 'days' | 'custom' | 'once';
const PRESETS: { v: FreqPreset; label: string; f?: ChoreFreq }[] = [
  { v: 'd1', label: 'Cada día', f: { type: 'days', n: 1 } },
  { v: 'd2', label: 'Cada 2 días', f: { type: 'days', n: 2 } },
  { v: 'w1', label: 'Cada semana', f: { type: 'days', n: 7 } },
  { v: 'w2', label: 'Cada 2 semanas', f: { type: 'days', n: 14 } },
  { v: 'm1', label: 'Cada mes', f: { type: 'months', n: 1 } },
  { v: 'days', label: 'Unos días concretos' },
  { v: 'custom', label: 'Otra…' },
  { v: 'once', label: 'Una vez', f: { type: 'once' } },
];
function presetOf(f: ChoreFreq): FreqPreset {
  if (f.type === 'weekdays') return 'days';
  const p = PRESETS.find((x) => x.f && JSON.stringify(x.f) === JSON.stringify(f));
  return p?.v ?? 'custom';
}

const OWNER_INFO: Record<ChoreOwner, { label: string; hint: string }> = {
  fixed: { label: 'Siempre igual', hint: 'La hace siempre la misma persona (o cualquiera, si no eliges a nadie).' },
  rotate: { label: 'Por turnos', hint: 'Cada vez que se hace, le toca a la siguiente persona.' },
  sunday: { label: 'El domingo', hint: 'Cada domingo os sale «Reparto de la semana» y elegís quién la hace (o la app reparte equilibrando puntos).' },
};

function ChoreSheet({ open, chore, idea, data, today, meId, onClose }: { open: boolean; chore?: Chore; idea?: Partial<Chore>; data: HouseData; today: string; meId: string | null; onClose: () => void }) {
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
  const key = open ? (chore?.id ?? `new:${idea?.title ?? ''}`) : null;
  if (key !== lastKey) {
    setLastKey(key);
    if (open) {
      const x = chore ?? blank();
      setD(x);
      setPreset(presetOf(x.freq));
      if (x.freq.type === 'months') { setUnit('months'); setN(x.freq.n); }
      else if (x.freq.type === 'days') { if (x.freq.n % 7 === 0) { setUnit('weeks'); setN(x.freq.n / 7); } else { setUnit('days'); setN(x.freq.n); } }
    }
  }
  const set = (p: Partial<Chore>) => setD((x) => ({ ...x, ...p }));
  const freq: ChoreFreq = preset === 'custom'
    ? (unit === 'months' ? { type: 'months', n: Math.max(1, n) } : { type: 'days', n: Math.max(1, n) * (unit === 'weeks' ? 7 : 1) })
    : preset === 'days' ? { type: 'weekdays', days: d.freq.type === 'weekdays' ? d.freq.days : [weekday(today)] }
    : PRESETS.find((p) => p.v === preset)!.f!;
  const valid = d.title.trim().length > 0 && (freq.type !== 'weekdays' || freq.days.length > 0);
  const save = () => {
    const next: Chore = { ...d, title: d.title.trim(), freq, items: d.shopping ? d.items ?? [] : undefined };
    if (next.owner === 'rotate' && !next.assigneeId) next.assigneeId = (next.candidates?.length ? next.candidates : fam.map((p) => p.id))[0];
    upsert<Chore>('chores', next);
    showToast(chore ? 'Guardado' : `«${next.title}» añadida`);
    onClose();
  };
  const toggleCandidate = (id: string) => {
    const cur = d.candidates?.length ? d.candidates : fam.map((p) => p.id);
    const nextC = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    set({ candidates: nextC.length === fam.length ? undefined : nextC, ...(d.owner === 'rotate' && d.assigneeId === id && !nextC.includes(id) ? { assigneeId: nextC[0] } : {}) });
  };
  const pool = d.candidates?.length ? d.candidates : fam.map((p) => p.id);

  return (
    <Sheet open={open} onClose={onClose} title={chore ? 'Tarea de casa' : 'Nueva tarea de casa'}>
      <Field label="¿Qué hay que hacer?">
        <div className="flex gap-2">
          <input className="field !min-h-12 text-[17px] font-semibold flex-1" value={d.title} placeholder="Poner la lavadora" autoFocus={!chore && !idea}
            onChange={(e) => set({ title: e.target.value })} />
          <MicButton value={d.title} onText={(t) => set({ title: t })} />
        </div>
      </Field>
      <div className="mb-3"><IconPicker value={d.icon} options={ICONS} onChange={(icon) => set({ icon })} /></div>

      <Field label="¿Cada cuánto?">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => <button type="button" key={p.v} className="chip" aria-pressed={preset === p.v} onClick={() => setPreset(p.v)}>{p.label}</button>)}
        </div>
      </Field>
      {preset === 'days' && (
        <div className="mb-3 -mt-1">
          <WeekdayPicker value={d.freq.type === 'weekdays' ? d.freq.days : [weekday(today)]} onChange={(days) => set({ freq: { type: 'weekdays', days } })} />
        </div>
      )}
      {preset === 'custom' && (
        <div className="flex items-center gap-2 mb-3 -mt-1">
          <span className="font-semibold">Cada</span>
          <input type="number" inputMode="numeric" min={1} max={365} className="field !w-20 text-center" value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
          <select className="field !w-auto" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
            <option value="days">días</option><option value="weeks">semanas</option><option value="months">meses</option>
          </select>
        </div>
      )}

      <Field label="¿Quién se encarga?">
        <Segmented value={d.owner} onChange={(owner) => set({ owner })} options={(Object.keys(OWNER_INFO) as ChoreOwner[]).map((k) => ({ value: k, label: OWNER_INFO[k].label }))} />
        <span className="block text-xs muted -mt-1 mb-2">{OWNER_INFO[d.owner].hint}</span>
        {d.owner === 'fixed' ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!d.assigneeId} onClick={() => set({ assigneeId: undefined })}>Cualquiera</button>
            {fam.map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={d.assigneeId === m.id} onClick={() => set({ assigneeId: m.id })}><Avatar member={m} size={26} /> {m.name}</button>)}
          </div>
        ) : (
          <>
            <span className="block text-xs font-bold mb-1">Entre quiénes</span>
            <div className="flex flex-wrap gap-2">
              {fam.map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={pool.includes(m.id)} onClick={() => toggleCandidate(m.id)}><Avatar member={m} size={26} /> {m.name}</button>)}
            </div>
            {d.owner === 'rotate' && pool.length > 1 && (
              <>
                <span className="block text-xs font-bold mt-3 mb-1">Ahora le toca a</span>
                <div className="flex flex-wrap gap-2">
                  {fam.filter((m) => pool.includes(m.id)).map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={(d.assigneeId ?? pool[0]) === m.id} onClick={() => set({ assigneeId: m.id })}><Avatar member={m} size={26} /> {m.name}</button>)}
                </div>
              </>
            )}
          </>
        )}
      </Field>

      <Field label="¿Cuánto cuesta?" hint="Lo más pesado da más estrellas.">
        <div className="flex gap-2">
          {([1, 2, 3] as const).map((e) => (
            <button type="button" key={e} className="chip flex-1 justify-center" aria-pressed={d.effort === e} onClick={() => set({ effort: e })}>
              {EFFORT_LABEL[e]} · +{e * 10}
            </button>
          ))}
        </div>
      </Field>

      <Toggle checked={!!d.shopping} onChange={(shopping) => set({ shopping, items: shopping ? d.items ?? [] : d.items })} label="🛒 Es una compra" hint="Lleva su propia lista: apuntáis lo que falta y al ir a comprar lo vais tachando." />

      <Field label={d.lastDone ? 'Última vez' : 'Primera vez'}>
        <input type="date" className="field" value={d.lastDone ?? d.startDate} max={d.lastDone ? today : undefined}
          onChange={(e) => e.target.value && set(d.lastDone ? { lastDone: e.target.value } : { startDate: e.target.value })} />
      </Field>

      <button className="btn btn-primary w-full mt-2" disabled={!valid} onClick={save}>{chore ? 'Guardar' : 'Añadir'}</button>

      {chore && (
        <>
          <div className="mt-5">
            <div className="eyebrow mb-2">¿Ya está hecha? ¿Quién la ha hecho?</div>
            <div className="flex flex-wrap gap-2">
              {fam.map((m) => <button key={m.id} className="chip !pl-1" onClick={() => { doChore(data, chore, m.id, today); onClose(); }}><Avatar member={m} size={26} /> {m.name}</button>)}
            </div>
          </div>
          {chore.history.length > 0 && (
            <div className="mt-5">
              <div className="eyebrow mb-1">Últimas veces</div>
              <ul className="text-sm flex flex-col gap-0.5">
                {chore.history.slice(-5).reverse().map((h, i) => (
                  <li key={i} className="flex justify-between"><span>{h.date.split('-').reverse().slice(0, 2).join('/')} · {data.members.find((m) => m.id === h.by)?.name ?? '—'}</span><span className="muted">+{h.points} ⭐</span></li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-2 mt-5">
            <button className="btn btn-ghost flex-1" onClick={() => { upsert<Chore>('chores', { ...chore, archived: true }); showToast(`«${chore.title}» en pausa`, () => upsert<Chore>('chores', chore)); onClose(); }}>Pausar</button>
            <ConfirmButton className="btn btn-danger flex-1" onConfirm={() => { remove('chores', chore.id); onClose(); }}>Borrar</ConfirmButton>
          </div>
        </>
      )}
    </Sheet>
  );
}

// ───────────────────────── La compra ─────────────────────────

function ShopSheet({ choreId, data, today, meId, onClose, onEdit }: { choreId: string | null; data: HouseData; today: string; meId: string | null; onClose: () => void; onEdit: (c: Chore) => void }) {
  const c = (data.chores ?? []).find((x) => x.id === choreId);
  const [text, setText] = useState('');
  if (!c) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const items = c.items ?? [];
  const save = (next: Chore['items']) => upsert<Chore>('chores', { ...c, items: next });
  const addText = (raw: string) => {
    // «leche, huevos y pan» → tres cosas.
    const names = raw.split(/,|\by\b|\n/).map((s) => s.trim()).filter(Boolean);
    const known = new Set(items.map((i) => i.name.toLowerCase()));
    const fresh = names.filter((x) => !known.has(x.toLowerCase())).map((name) => ({ id: uid('it'), name: name[0].toUpperCase() + name.slice(1), checked: false, by: meId ?? undefined }));
    if (fresh.length) save([...items, ...fresh]);
    setText('');
  };
  const got = items.filter((i) => i.checked).length;
  const owner = ownerNow(data, c, today);
  const by = meId ?? owner ?? people(data)[0]?.id;
  return (
    <Sheet open onClose={onClose} title={`${c.icon ?? '🛒'} ${c.title}`}>
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); if (text.trim()) addText(text); }}>
        <input className="field flex-1" value={text} placeholder="Leche, huevos y pan" onChange={(e) => setText(e.target.value)} aria-label="Añadir a la lista" />
        <MicButton value={text} onText={setText} />
        <button className="btn btn-primary !px-3" aria-label="Añadir" disabled={!text.trim()}><Icon name="plus" size={20} /></button>
      </form>
      {items.length === 0 ? (
        <p className="panel p-5 text-center muted">La lista está vacía. Apunta lo que falte en casa: se puede decir de corrido, «leche, huevos y pan».</p>
      ) : (
        <ul className="card divide-y line mb-3">
          {[...items].sort((a, b) => Number(a.checked) - Number(b.checked)).map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-3 py-2 line">
              <button className="check-ring !w-9 !h-9" aria-pressed={i.checked} aria-label={i.checked ? `Desmarcar ${i.name}` : `Ya tengo ${i.name}`}
                onClick={() => save(items.map((x) => (x.id === i.id ? { ...x, checked: !x.checked } : x)))}>
                <Icon name="check" size={16} strokeWidth={2.6} />
              </button>
              <span className={`flex-1 min-w-0 font-semibold ${i.checked ? 'line-through muted' : ''}`}>{i.name}</span>
              <button className="w-9 h-9 flex items-center justify-center muted" aria-label={`Quitar ${i.name}`} onClick={() => save(items.filter((x) => x.id !== i.id))}><Icon name="x" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn btn-primary w-full" disabled={!by} onClick={() => { if (by) doChore(data, c, by, today); onClose(); }}>
        <Icon name="check" size={18} /> Compra hecha · +{pointsFor(c)} ⭐
      </button>
      <p className="text-xs muted text-center mt-2">{got ? `Lo tachado (${got}) sale de la lista; lo demás se queda para la próxima.` : 'Ve tachando lo que metes en el carro.'}</p>
      <button className="text-sm underline muted w-full mt-3" onClick={() => onEdit(c)}>Cambiar cada cuánto o quién la hace</button>
    </Sheet>
  );
}

// ───────────────────────── Reparto del domingo ─────────────────────────

function SplitSheet({ weekStart, data, onClose }: { weekStart: string | null; data: HouseData; onClose: () => void }) {
  const fam = people(data);
  if (!weekStart) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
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
  return (
    <Sheet open onClose={onClose} title="Reparto de la semana">
      <p className="text-sm muted mb-3">Toca quién hace cada tarea. Si no os decidís, que reparta la app: lo equilibra por estrellas.</p>
      <div className="flex flex-wrap gap-2 mb-3">
        {fam.map((m) => <span key={m.id} className="chip !pl-1 !min-h-9 text-sm"><Avatar member={m} size={24} /> {m.name} · {load.get(m.id)} ⭐</span>)}
      </div>
      <ul className="flex flex-col gap-3 mb-4">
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
      <button className="btn btn-soft w-full mb-2" onClick={auto}>✨ Que reparta la app</button>
      <button className="btn btn-primary w-full" onClick={onClose}>Listo</button>
    </Sheet>
  );
}

// ───────────────────────── Premios ─────────────────────────

function Rewards({ data, meId, today, disabled, onEdit, onNew }: { data: HouseData; meId: string | null; today: string; disabled?: boolean; onEdit: (r: Reward) => void; onNew: (idea?: Partial<Reward>) => void }) {
  const rewards = data.rewards ?? [];
  const balance = meId ? scoreFor(data, meId, today, ws(data)).balance : 0;
  const redeem = (r: Reward) => {
    if (!meId) return;
    upsert<Reward>('rewards', { ...r, redeemed: [...(r.redeemed ?? []), { by: meId, date: today, cost: r.cost }] });
    celebrate({ title: `¡A disfrutar: ${r.icon ?? '🎁'} ${r.title}!`, sub: `Te quedan ${balance - r.cost} ⭐`, big: true });
    showToast(`Canjeado: ${r.title}`, () => upsert<Reward>('rewards', r));
  };
  const visible = rewards.filter((r) => !r.forMember || r.forMember === meId);
  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-lg font-extrabold">🎁 Premios</h3>
        <button className="text-sm font-bold" style={{ color: 'var(--brand)' }} disabled={disabled} onClick={() => onNew()}>+ Premio</button>
      </div>
      {visible.length === 0 ? (
        <div className="panel p-4">
          <p className="text-sm mb-3">Poned premios que os apetezcan de verdad. Las estrellas se canjean por ellos (y no bajan de nivel).</p>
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
                  <span className="block text-xs muted">{r.cost} ⭐{mineCount ? ` · canjeado ${mineCount}×` : ''}</span>
                </button>
                <div className="bar"><span style={{ width: `${pct}%`, background: ok ? 'var(--sage)' : undefined }} /></div>
                {ok ? (
                  <ConfirmButton className="btn btn-primary !min-h-9 text-sm" confirmLabel="¿Canjear? Toca otra vez" onConfirm={() => redeem(r)}>Canjear</ConfirmButton>
                ) : (
                  <span className="text-xs muted text-center">Te faltan {r.cost - balance} ⭐</span>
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
    <Sheet open={open} onClose={onClose} title={reward ? 'Premio' : 'Nuevo premio'}>
      <Field label="Premio"><input className="field !min-h-12 font-semibold" value={d.title} placeholder="Elijo la cena del viernes" onChange={(e) => set({ title: e.target.value })} /></Field>
      <div className="mb-3"><IconPicker value={d.icon} options={['🎁', '🍿', '🍕', '🍦', '😎', '🛋️', '🎮', '📚', '🎬', '💆', '🌳', '💶']} onChange={(icon) => set({ icon })} /></div>
      <Field label="Cuesta" hint="Como referencia: una tarea normal da 20 ⭐.">
        <div className="flex flex-wrap gap-2">
          {[50, 100, 150, 200, 300, 500].map((c) => <button type="button" key={c} className="chip" aria-pressed={d.cost === c} onClick={() => set({ cost: c })}>{c} ⭐</button>)}
        </div>
      </Field>
      {fam.length > 1 && (
        <Field label="¿Para quién?">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" aria-pressed={!d.forMember} onClick={() => set({ forMember: undefined })}>Para cualquiera</button>
            {fam.map((m) => <button type="button" key={m.id} className="chip !pl-1" aria-pressed={d.forMember === m.id} onClick={() => set({ forMember: m.id })}><Avatar member={m} size={26} /> {m.name}</button>)}
          </div>
        </Field>
      )}
      <button className="btn btn-primary w-full mt-2" disabled={!d.title.trim()} onClick={() => { upsert<Reward>('rewards', { ...d, title: d.title.trim() }); onClose(); }}>{reward ? 'Guardar' : 'Añadir premio'}</button>
      {reward && <ConfirmButton className="btn btn-danger w-full mt-3" onConfirm={() => { remove('rewards', reward.id); onClose(); }}>Borrar premio</ConfirmButton>}
    </Sheet>
  );
}

// ───────────────────────── En «Ahora» ─────────────────────────

/** Lo de casa que me toca hoy, con la casilla a mano. */
export function HomeTodayCard({ data, today, meId, onMore }: { data: HouseData; today: string; meId: string; onMore: () => void }) {
  const list = (data.chores ?? []).filter((c) => {
    if (c.archived) return false;
    const s = dueState(c, today).state;
    if (s !== 'late' && s !== 'today') return false;
    const o = ownerNow(data, c, today);
    return !o || o === meId;
  });
  if (!list.length) return null;
  const byId = new Map(data.members.map((m) => [m.id, m]));
  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="eyebrow">🏠 En casa hoy · {list.reduce((s, c) => s + pointsFor(c), 0)} ⭐</h3>
        <button className="text-sm font-bold" style={{ color: 'var(--brand)' }} onClick={onMore}>Ver Casa</button>
      </div>
      <ul className="card divide-y line">
        {list.slice(0, 4).map((c) => <ChoreRow key={c.id} c={c} data={data} today={today} meId={meId} byId={byId} onOpen={onMore} />)}
      </ul>
      {list.length > 4 && <p className="text-xs muted mt-1">Y {list.length - 4} más en Casa.</p>}
    </section>
  );
}
