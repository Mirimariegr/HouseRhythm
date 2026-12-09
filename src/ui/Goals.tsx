import { useState } from 'react';
import type { Goal, HouseData } from '../core/model';
import { uid } from '../core/ids';
import { goalProgress, goalStreak, fmtAmount } from '../core/goals';
import { defaultIcon } from '../core/library';
import { addDays } from '../core/time';
import { shortDate } from '../i18n';
import { upsert, removeMany, showToast } from '../store';
import { ConfirmButton, Field, MemberPicker, Segmented, Sheet, Toggle } from './controls';
import { Icon } from './icons';
import { useMembers } from './ctx';
import { NumberInput } from './NumberInput';

/** Objetivos de la semana con barra de progreso y registro en un toque. */
export function GoalsCard({ data, weekStart, today, meId, compact = false }: { data: HouseData; weekStart: string; today: string; meId: string | null; compact?: boolean }) {
  const [edit, setEdit] = useState<Goal | 'new' | null>(null);
  const [logFor, setLogFor] = useState<Goal | null>(null);
  const goals = (data.goals ?? []).filter((g) => !g.archived);
  if (compact && goals.length === 0) return null;
  const inWeek = today >= weekStart && today <= addDays(weekStart, 6);
  const logDate = inWeek ? today : weekStart;

  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-lg font-bold">Retos de la semana</h3>
        <button className="text-sm underline" onClick={() => setEdit('new')}>+ Reto</button>
      </div>
      {goals.length === 0 ? (
        <button className="panel p-4 w-full text-left text-sm muted" onClick={() => setEdit('new')}>
          Un reto pequeño para la semana: «Correr 3 veces» o «Noruego 2 h». Vas sumando cuando lo haces, ves cuánto falta y cada semana cumplida suma a tu racha 🔥.
        </button>
      ) : (
        <ul className="flex flex-col gap-2">
          {goals.map((g) => {
            const p = goalProgress(g, data, weekStart);
            const full = p.done >= p.target;
            const st = goalStreak(g, data, weekStart);
            return (
              <li key={g.id} className="card p-3">
                <div className="flex items-center gap-3">
                  <button className="flex-1 min-w-0 text-left" onClick={() => setEdit(g)}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold truncate">{g.icon ?? defaultIcon(g.title, 'goal')} {g.title}</span>
                      <span className="mono text-sm shrink-0">{String(p.done).replace('.', ',')}/{fmtAmount(p.target, g.unit)}</span>
                    </div>
                    <div className="h-2.5 rounded-full mt-1.5 overflow-hidden" style={{ background: 'var(--bg-deep)' }} role="progressbar" aria-valuenow={Math.round(p.pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={g.title}>
                      <div className="h-full rounded-full transition-all" style={{ width: `${p.pct * 100}%`, background: full ? 'var(--sun)' : 'var(--brand)' }} />
                    </div>
                    <div className="text-xs muted mt-1">
                      {full ? '🎉 ¡Reto conseguido esta semana!' : `Faltan ${fmtAmount(p.left, g.unit)}`}
                      {st.current > 1 && <b style={{ color: 'var(--sun-ink, var(--ink))' }}> · 🔥 {st.current} semanas seguidas</b>}
                      {st.current <= 1 && st.best > 1 && ` · Mejor racha: ${st.best} semanas`}
                      {Object.keys(p.byVariant).length > 0 && ` · ${Object.entries(p.byVariant).map(([v, n]) => `${v} ${n}`).join(' · ')}`}
                    </div>
                  </button>
                  <button className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
                    aria-label={`Registrar ${g.title}`} onClick={() => setLogFor(g)}><Icon name="plus" size={20} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <LogSheet goal={logFor} date={logDate} meId={meId} data={data} weekStart={weekStart} onClose={() => setLogFor(null)} />
      {edit && <GoalSheet data={data} goal={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function LogSheet({ goal, date, meId, data, weekStart, onClose }: { goal: Goal | null; date: string; meId: string | null; data: HouseData; weekStart: string; onClose: () => void }) {
  const [variant, setVariant] = useState<string | undefined>();
  const [custom, setCustom] = useState(60);
  if (!goal) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const add = (minutes?: number, v?: string) => {
    const entry = { id: uid('ge'), date, minutes, variant: v ?? variant, by: meId ?? undefined };
    const next = { ...goal, entries: [...goal.entries, entry] };
    const before = goalProgress(goal, data, weekStart);
    const after = goalProgress(next, data, weekStart);
    upsert<Goal>('goals', next);
    onClose();
    setVariant(undefined);
    const won = before.done < before.target && after.done >= after.target;
    const streak = won ? goalStreak(next, data, weekStart).current : 0;
    showToast(won ? `🎉 ¡Reto «${goal.title}» conseguido!${streak > 1 ? ` 🔥 ${streak} semanas seguidas` : ''}` : `Apuntado en «${goal.title}» · faltan ${fmtAmount(after.left, goal.unit)}`, () => upsert<Goal>('goals', goal));
  };
  const variants = goal.variants?.filter((v) => v.trim()) ?? [];
  return (
    <Sheet open onClose={onClose} title={`Registrar · ${goal.title}`}>
      <p className="text-sm muted mb-3">Se apunta el {shortDate(date)}.</p>
      {goal.unit === 'times' ? (
        variants.length > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            {variants.map((v) => <button key={v} className="btn btn-soft" onClick={() => add(undefined, v)}>{defaultIcon(v, 'goal')} {v}</button>)}
            <button className="btn btn-ghost" onClick={() => add(undefined, undefined)}>Otra cosa</button>
          </div>
        ) : (
          <button className="btn btn-primary w-full" onClick={() => add()}>+1 vez</button>
        )
      ) : (
        <>
          {variants.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mb-3">
              {variants.map((v) => <button key={v} className="chip text-sm" aria-pressed={variant === v} onClick={() => setVariant(variant === v ? undefined : v)}>{v}</button>)}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            {[30, 60, 90, 120, 180, 240].map((m) => (
              <button key={m} className="btn btn-soft" onClick={() => add(m)}>+{m < 60 ? `${m} min` : `${String(m / 60).replace('.', ',')} h`}</button>
            ))}
          </div>
          <div className="flex gap-2 mt-3 items-center">
            <NumberInput className="field !w-24" value={custom} onValue={setCustom} fallback={60} aria-label="Minutos" />
            <span className="text-sm muted">min</span>
            <button className="btn btn-primary flex-1" disabled={custom <= 0} onClick={() => add(custom)}>Apuntar</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function GoalSheet({ data, goal, onClose }: { data: HouseData; goal: Goal | null; onClose: () => void }) {
  const { people } = useMembers(data);
  const [d, setD] = useState<Goal>(() => goal ?? {
    id: uid('goal'), householdId: data.household.id, title: '', unit: 'hours', target: 8, entries: [], countAgenda: true,
  });
  const [variantText, setVariantText] = useState((goal?.variants ?? []).join(', '));
  const save = () => {
    const variants = variantText.split(',').map((v) => v.trim()).filter(Boolean);
    upsert<Goal>('goals', { ...d, title: d.title.trim(), variants: variants.length ? variants : undefined, icon: d.icon ?? defaultIcon(d.title, 'goal') });
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={goal ? 'Editar reto' : 'Nuevo reto semanal'}>
      <div className="flex flex-col gap-4">
        <Field label="Qué">
          <input className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Correr, Deporte, Noruego…" autoFocus={!goal} />
        </Field>
        <Field label="Cómo se mide">
          <Segmented value={d.unit} onChange={(unit) => setD({ ...d, unit, target: unit === 'hours' ? 8 : 6 })} options={[
            { value: 'hours', label: 'Horas' }, { value: 'times', label: 'Veces' },
          ]} />
        </Field>
        <Field label={d.unit === 'hours' ? 'Horas por semana' : 'Veces por semana'}>
          <NumberInput className="field" value={d.target} onValue={(target) => setD({ ...d, target })} fallback={1} decimals={d.unit === 'hours'} />
        </Field>
        <Field label="Variantes (opcional)" hint="Separadas por comas: correr, gym, natación. Cada vez eliges cuál has hecho.">
          <input className="field" value={variantText} onChange={(e) => setVariantText(e.target.value)} placeholder="Correr, Gym" />
        </Field>
        <Field label="De quién">
          <MemberPicker members={people} value={d.memberId} onChange={(memberId) => setD({ ...d, memberId })} allowNone noneLabel="De la casa" />
        </Field>
        <Toggle checked={d.countAgenda !== false} onChange={(countAgenda) => setD({ ...d, countAgenda })}
          label="Sumar lo hecho en la agenda" hint="Si un plan con ese nombre (o una variante) se marca como hecho, cuenta solo." />
        <button className="btn btn-primary" disabled={!d.title.trim() || d.target <= 0} onClick={save}>Guardar</button>
        {goal && (
          <ConfirmButton confirmLabel="¿Borrar? Podrás deshacerlo" onConfirm={() => { removeMany([{ coll: 'goals', id: goal.id }], 'Reto borrado'); onClose(); }}>
            <Icon name="trash" size={18} /> Borrar objetivo
          </ConfirmButton>
        )}
      </div>
    </Sheet>
  );
}
