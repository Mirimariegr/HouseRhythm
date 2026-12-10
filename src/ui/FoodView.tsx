import { useEffect, useMemo, useState } from 'react';
import type { BodyEntry, DietPlan, HouseData, Ingredient, Meal, MealItem, MealSlot, Member, Recipe, ShoppingList } from '../core/model';
import { SLOTS, macroSplit, macroTargets, sumItems, type Totals, addToList, kcalTargetOf, menuWarnings, allFoods, copyMenu, dayTotals, estimateKcal, ingredientFrom, itemFromFood, itemFromRecipe, recipeNutrients, scaleItem, shoppingFromMeals, weekAverage } from '../core/food';
import { fmtAmount } from '../core/shopping';
import { uid } from '../core/ids';
import { addDays } from '../core/time';
import { dayLabel, shortDate } from '../i18n';
import { remove, removeMany, showToast, upsert } from '../store';
import { Avatar, ConfirmButton, Field, Segmented, Sheet } from './controls';
import { Icon } from './icons';
import { NumberInput } from './NumberInput';
import { FoodPicker, type Picked } from './FoodPicker';
import { ShopView } from './ShopView';
import { startOf } from './AgendaView';
import { useFeatures } from './features';
import { MenuOrganizer } from './MenuOrganizer';

type Tab = 'menu' | 'today' | 'calc' | 'progress' | 'shop';

/** Comida: menú de la semana, lo de hoy (kcal), progreso (peso y medidas, privado) y la compra. */
export function FoodView({ data, meId, today, listId, setListId }: { data: HouseData; meId: string | null; today: string; listId: string | null; setListId: (id: string) => void }) {
  const features = useFeatures();
  const [tab, setTab] = useState<Tab>(listId ? 'shop' : 'menu');
  useEffect(() => { if (listId) setTab('shop'); }, [listId]);
  const opts: { value: Tab; label: string }[] = [
    { value: 'menu', label: 'Menú' }, { value: 'today', label: 'Hoy' }, { value: 'calc', label: 'Calcular' }, { value: 'progress', label: 'Progreso' },
    ...(features.shop ? [{ value: 'shop' as Tab, label: 'Compra' }] : []),
  ];
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={tab} onChange={setTab} options={opts} />
      {tab === 'menu' && <MenuTab data={data} today={today} meId={meId} />}
      {tab === 'today' && <TodayTab data={data} today={today} meId={meId} />}
      {tab === 'calc' && <CalcTab data={data} today={today} meId={meId} onLogged={() => setTab('today')} />}
      {tab === 'progress' && <ProgressTab data={data} today={today} meId={meId} />}
      {tab === 'shop' && <ShopView data={data} listId={listId} setListId={setListId} meId={meId} today={today} />}
    </div>
  );
}

const eaters = (data: HouseData) => data.members.filter((m) => m.kind === 'person' && !m.inactive).sort((a, b) => a.order - b.order);
const slotOf = (id: MealSlot) => SLOTS.find((s) => s.id === id)!;

function toItem(data: HouseData, p: Picked): MealItem {
  return p.kind === 'recipe' ? itemFromRecipe(p.recipe, allFoods(data), p.servings) : itemFromFood(p.food, p.amount);
}

const itemLabel = (i: MealItem) => i.unit === 'ración' ? (i.amount === 1 ? '' : `${String(i.amount).replace('.', ',')} rac.`) : `${String(i.amount).replace('.', ',')} ${i.unit}`;

// ───────────── Menú ─────────────

function MenuTab({ data, today, meId }: { data: HouseData; today: string; meId: string | null }) {
  const [week, setWeek] = useState(() => startOf(today));
  const [adding, setAdding] = useState<{ date: string; slot: MealSlot } | null>(null);
  const [who, setWho] = useState<string[]>(() => eaters(data).map((m) => m.id));
  const [openMeal, setOpenMeal] = useState<string | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [recipesOpen, setRecipesOpen] = useState(false);
  const [dietFor, setDietFor] = useState<Member | null>(null);
  const [suggest, setSuggest] = useState<string | null>(null);
  const meals = data.meals ?? [];
  const people = eaters(data);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const weekMeals = meals.filter((m) => m.planned && m.date >= week && m.date <= addDays(week, 6));
  const prevMeals = meals.filter((m) => m.planned && m.date >= addDays(week, -7) && m.date < week);
  const warnings = menuWarnings(data, week, today);
  const nameOf = (id: string) => data.members.find((m) => m.id === id)?.name ?? '';

  const add = (p: Picked) => {
    if (!adding) return;
    const ids = who.length ? who : people.map((m) => m.id);
    const key = [...ids].sort().join(',');
    const existing = meals.find((m) => m.planned && m.date === adding.date && m.slot === adding.slot && [...m.memberIds].sort().join(',') === key);
    const item = toItem(data, p);
    if (existing) upsert<Meal>('meals', { ...existing, items: [...existing.items, item] });
    else upsert<Meal>('meals', { id: uid('meal'), householdId: data.household.id, date: adding.date, slot: adding.slot, memberIds: ids, items: [item], planned: true });
  };
  const repeat = () => {
    const copies = copyMenu(meals, addDays(week, -7), week);
    copies.forEach((m) => upsert<Meal>('meals', m));
    showToast(`${copies.length} comidas copiadas de la semana pasada`, () => { copies.forEach((m) => remove('meals', m.id)); });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button className="w-10 h-10 rounded-full panel flex items-center justify-center" aria-label="Semana anterior" onClick={() => setWeek(addDays(week, -7))}><Icon name="left" size={18} /></button>
        <div className="flex-1 text-center font-bold">{week === startOf(today) ? 'Esta semana' : `Semana del ${shortDate(week)}`}</div>
        <button className="w-10 h-10 rounded-full panel flex items-center justify-center" aria-label="Semana siguiente" onClick={() => setWeek(addDays(week, 7))}><Icon name="right" size={18} /></button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1" aria-label="Plan de cada persona">
        {people.map((p) => {
          const k = kcalTargetOf(data, p.id);
          return (
            <button key={p.id} className="chip text-sm shrink-0" onClick={() => setDietFor(p)}>
              <Avatar member={p} size={20} /> {p.name} <span className="muted text-xs">{k ? `${k} kcal` : 'sin plan'}</span>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn btn-primary !min-h-11 text-sm !px-2" onClick={() => setSuggest('')}>✨ Sugerir</button>
        <button className="btn btn-soft !min-h-11 text-sm !px-2" disabled={!weekMeals.length} onClick={() => setShopOpen(true)}>🛒 Compra</button>
        <button className="btn btn-soft !min-h-11 text-sm !px-2" onClick={() => setRecipesOpen(true)}>📖 Recetas</button>
      </div>
      {warnings.length > 0 && (
        <section className="rounded-2xl p-3 warn-bg">
          <h3 className="font-bold text-sm">⚠️ El menú no cuadra con el plan</h3>
          <ul className="text-sm mt-1 flex flex-col gap-0.5">
            {warnings.slice(0, 4).map((w) => <li key={w.date + w.memberId + w.kind}><span className="capitalize">{dayLabel(w.date).split(' ')[0]}</span> · {nameOf(w.memberId)}: {w.text}</li>)}
            {warnings.length > 4 && <li className="muted">y {warnings.length - 4} más</li>}
          </ul>
          <button className="btn btn-ghost w-full !min-h-9 text-sm mt-2" onClick={() => setSuggest('Ajusta el menú de esta semana para que cuadre con el plan de cada persona: completa lo que falta y avisa de lo que sobra.')}>✨ Que el organizador lo ajuste</button>
        </section>
      )}
      {weekMeals.length === 0 && prevMeals.length > 0 && (
        <button className="btn btn-ghost" onClick={repeat}><Icon name="copy" size={18} /> Repetir el menú de la semana pasada</button>
      )}
      {weekMeals.length === 0 && prevMeals.length === 0 && (
        <p className="panel p-3 text-sm">No hace falta llenarlo todo: empieza por 3 o 4 comidas. Toca <b>+</b> en una comida, busca un plato o un alimento y elige quién come.</p>
      )}
      {days.map((d) => (
        <section key={d} className={`card p-3 ${d === today ? 'ring-2 ring-[var(--brand)]' : ''}`}>
          <h3 className="font-bold capitalize mb-1.5">{dayLabel(d)}{d === today && <span className="text-xs font-semibold ml-2" style={{ color: 'var(--brand)' }}>hoy</span>}</h3>
          <div className="flex flex-col">
            {SLOTS.filter((s) => s.id !== 'picoteo' || weekMeals.some((m) => m.date === d && m.slot === 'picoteo')).map((s) => {
              const here = weekMeals.filter((m) => m.date === d && m.slot === s.id);
              return (
                <div key={s.id} className="flex items-start gap-2 py-1.5 border-t line first:border-t-0">
                  <span className="w-24 shrink-0 text-sm muted pt-1">{s.icon} {s.label}</span>
                  <div className="flex-1 min-w-0 flex flex-wrap gap-1.5">
                    {here.map((m) => (
                      <button key={m.id} className="chip text-sm !min-h-8 max-w-full" onClick={() => setOpenMeal(m.id)}>
                        <span className="truncate">{m.items.map((i) => `${i.icon ?? ''}${i.name}`).join(', ') || '—'}</span>
                        {m.memberIds.length < people.length && <span className="flex -space-x-1.5 ml-1">{m.memberIds.map((id) => <Avatar key={id} member={data.members.find((x) => x.id === id)} size={16} />)}</span>}
                        {Object.values(m.eaten ?? {}).some((v) => v === 'yes') && <span aria-label="cumplido">✓</span>}
                      </button>
                    ))}
                  </div>
                  <button className="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--bg-deep)' }} aria-label={`Añadir a ${s.label} del ${dayLabel(d)}`}
                    onClick={() => { setWho(people.map((m) => m.id)); setAdding({ date: d, slot: s.id }); }}><Icon name="plus" size={16} /></button>
                </div>
              );
            })}
          </div>
          {weekMeals.some((m) => m.date === d) && (
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5 pt-1.5 border-t line text-xs">
              {people.map((p) => {
                const k = dayTotals(meals, p.id, d).planned.kcal;
                const t = kcalTargetOf(data, p.id);
                const w = warnings.find((x) => x.date === d && x.memberId === p.id && x.kind !== 'protein');
                return <span key={p.id} className={w ? 'font-semibold' : 'muted'} style={w ? { color: 'var(--warn)' } : undefined}>{p.name} {k}{t ? `/${t}` : ''} kcal{w ? ' ⚠️' : ''}</span>;
              })}
            </div>
          )}
        </section>
      ))}
      <button className="text-sm underline self-center" onClick={() => setAdding({ date: today >= week && today <= addDays(week, 6) ? today : week, slot: 'picoteo' })}>+ Añadir un picoteo</button>

      <FoodPicker open={!!adding} data={data} onClose={() => setAdding(null)} onPick={add}
        title={adding ? `${slotOf(adding.slot).label} · ${dayLabel(adding.date)}` : ''}
        extra={people.length > 1 ? <WhoBar people={people} who={who} setWho={setWho} /> : undefined} />
      <MealSheet data={data} mealId={openMeal} meId={meId} onClose={() => setOpenMeal(null)} />
      <ShopFromMenu data={data} open={shopOpen} week={week} today={today} meId={meId} onClose={() => setShopOpen(false)} />
      <RecipesSheet data={data} open={recipesOpen} onClose={() => setRecipesOpen(false)} />
      <DietSheet data={data} member={dietFor} onClose={() => setDietFor(null)} />
      <MenuOrganizer data={data} open={suggest !== null} initial={suggest ?? ''} week={week} today={today} onClose={() => setSuggest(null)} />
    </div>
  );
}

/** Quién come (arriba del buscador). */
function WhoBar({ people, who, setWho }: { people: Member[]; who: string[]; setWho: (v: string[]) => void }) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 mb-3">
      <span className="text-xs font-semibold shrink-0">Comen:</span>
      {people.map((p) => {
        const on = who.includes(p.id);
        return (
          <button key={p.id} className="chip text-sm !min-h-8 shrink-0" aria-pressed={on}
            onClick={() => setWho(on ? who.filter((x) => x !== p.id) : [...who, p.id])}>
            <Avatar member={p} size={18} /> {p.name}
          </button>
        );
      })}
    </div>
  );
}

function MealSheet({ data, mealId, meId, onClose }: { data: HouseData; mealId: string | null; meId: string | null; onClose: () => void }) {
  const meal = (data.meals ?? []).find((m) => m.id === mealId);
  const [adding, setAdding] = useState(false);
  const people = eaters(data);
  if (!meal) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const save = (m: Meal) => upsert<Meal>('meals', m);
  return (
    <Sheet open onClose={onClose} title={`${slotOf(meal.slot).icon} ${slotOf(meal.slot).label} · ${dayLabel(meal.date)}`}>
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {meal.items.map((it) => (
            <li key={it.id} className="panel p-2.5 flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold truncate">{it.icon} {it.name}</span>
                <span className="block text-xs muted">{it.kcal} kcal por persona</span>
              </span>
              <NumberInput className="field !w-20 !min-h-9 text-sm" value={it.amount} decimals fallback={1} aria-label={`Cantidad de ${it.name}`}
                onValue={(v) => v > 0 && save({ ...meal, items: meal.items.map((x) => (x.id === it.id ? scaleItem(x, v) : x)) })} />
              <span className="text-xs muted w-10">{it.unit === 'ración' ? 'rac.' : it.unit}</span>
              <button className="w-8 h-8 rounded-full flex items-center justify-center" aria-label={`Quitar ${it.name}`}
                onClick={() => { const items = meal.items.filter((x) => x.id !== it.id); if (items.length) save({ ...meal, items }); else { remove('meals', meal.id); onClose(); } }}><Icon name="x" size={16} /></button>
            </li>
          ))}
        </ul>
        <button className="btn btn-ghost" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Añadir algo más</button>
        {people.length > 1 && (
          <Field label="Quién come">
            <div className="flex gap-1.5 flex-wrap">
              {people.map((p) => {
                const on = meal.memberIds.includes(p.id);
                return <button key={p.id} className="chip text-sm" aria-pressed={on} onClick={() => { const ids = on ? meal.memberIds.filter((x) => x !== p.id) : [...meal.memberIds, p.id]; if (ids.length) save({ ...meal, memberIds: ids }); }}><Avatar member={p} size={18} /> {p.name}</button>;
              })}
            </div>
          </Field>
        )}
        {meId && meal.memberIds.includes(meId) && <EatenButtons meal={meal} memberId={meId} />}
        <ConfirmButton onConfirm={() => { removeMany([{ coll: 'meals', id: meal.id }], 'Comida quitada del menú'); onClose(); }}><Icon name="trash" size={18} /> Quitar del menú</ConfirmButton>
      </div>
      <FoodPicker open={adding} data={data} onClose={() => setAdding(false)} onPick={(p) => save({ ...meal, items: [...meal.items, toItem(data, p)] })} />
    </Sheet>
  );
}

function EatenButtons({ meal, memberId, compact }: { meal: Meal; memberId: string; compact?: boolean }) {
  const st = meal.eaten?.[memberId];
  const mark = (v?: 'yes' | 'no') => {
    const eaten = { ...(meal.eaten ?? {}) };
    if (v) eaten[memberId] = v; else delete eaten[memberId];
    upsert<Meal>('meals', { ...meal, eaten });
  };
  if (st) return (
    <div className="flex items-center gap-2 text-sm">
      <span className="font-semibold" style={{ color: st === 'yes' ? 'var(--brand)' : 'var(--muted)' }}>{st === 'yes' ? '✓ Cumplido' : '✗ No lo comí'}</span>
      <button className="underline muted" onClick={() => mark()}>Cambiar</button>
    </div>
  );
  return (
    <div className="flex gap-2">
      <button className={`btn btn-soft flex-1 ${compact ? '!min-h-9 text-sm' : ''}`} onClick={() => mark('yes')}><Icon name="check" size={16} /> Lo he comido</button>
      <button className={`btn btn-ghost ${compact ? '!min-h-9 text-sm' : ''}`} onClick={() => mark('no')}>No</button>
    </div>
  );
}

function ShopFromMenu({ data, open, week, today, meId, onClose }: { data: HouseData; open: boolean; week: string; today: string; meId: string | null; onClose: () => void }) {
  const from = today > week ? today : week;
  const to = addDays(week, 6);
  const lines = useMemo(() => (open ? shoppingFromMeals(data, data.meals ?? [], from, to) : []), [open, data, from, to]);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [listId, setListId] = useState<string | undefined>();
  const list = data.lists.find((l) => l.id === listId) ?? [...data.lists].sort((a, b) => a.order - b.order)[0];
  const go = () => {
    if (!list) return;
    const chosen = lines.filter((l) => !skip.has(l.name));
    const r = addToList(list, chosen, meId ?? undefined);
    upsert<ShoppingList>('lists', r.list);
    showToast(`${[r.added && `${r.added} añadidos`, r.merged && `${r.merged} sumados`].filter(Boolean).join(' y ')} en «${list.name}»`, () => upsert<ShoppingList>('lists', list));
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Lista de la compra del menú">
      <div className="flex flex-col gap-3">
        <p className="text-sm muted">Del {shortDate(from)} al {shortDate(to)}, para todas las personas que comen. Desmarca lo que ya tengáis en casa.</p>
        {lines.length === 0 ? (
          <p className="panel p-3 text-sm">Las comidas de esta semana no tienen ingredientes. Usa recetas con ingredientes o añade alimentos sueltos (pan, leche…).</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {lines.map((l) => {
              const on = !skip.has(l.name);
              return (
                <li key={l.name + l.unit}>
                  <button className="w-full flex items-center gap-3 py-1.5 text-left" onClick={() => setSkip((s) => { const n = new Set(s); if (on) n.add(l.name); else n.delete(l.name); return n; })}>
                    <span className="w-6 h-6 rounded-md border-2 shrink-0 flex items-center justify-center" style={{ borderColor: on ? 'var(--brand)' : 'var(--line)', background: on ? 'var(--brand)' : 'transparent', color: 'var(--on-brand)' }}>{on && <Icon name="check" size={14} strokeWidth={2.6} />}</span>
                    <span className={`flex-1 ${on ? '' : 'line-through muted'}`}>{l.name}</span>
                    <span className="text-sm muted mono">{fmtAmount(l.amount, l.unit)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {data.lists.length > 1 && (
          <Field label="A la lista">
            <div className="flex gap-1.5 flex-wrap">
              {data.lists.map((l) => <button key={l.id} className="chip text-sm" aria-pressed={l.id === list?.id} onClick={() => setListId(l.id)}>{l.icon} {l.name}</button>)}
            </div>
          </Field>
        )}
        <button className="btn btn-primary" disabled={!list || lines.length === skip.size} onClick={go}>Añadir {lines.length - skip.size} a «{list?.name ?? 'la lista'}»</button>
      </div>
    </Sheet>
  );
}

// ───────────── Recetas ─────────────

function RecipesSheet({ data, open, onClose }: { data: HouseData; open: boolean; onClose: () => void }) {
  const [edit, setEdit] = useState<Recipe | 'new' | null>(null);
  const foods = allFoods(data);
  return (
    <Sheet open={open} onClose={onClose} title={edit ? (edit === 'new' ? 'Nueva receta' : edit.name) : 'Recetas'}>
      {edit ? (
        <RecipeForm data={data} recipe={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm muted">Los platos que soléis hacer. Con ingredientes, salen solas las kcal por ración y la lista de la compra.</p>
          {(data.recipes ?? []).map((r) => (
            <button key={r.id} className="card p-3 text-left flex items-center gap-3" onClick={() => setEdit(r)}>
              <span className="text-2xl">{r.icon ?? '🍲'}</span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">{r.name}</span><span className="block text-xs muted">{r.servings} raciones · {recipeNutrients(r, foods).kcal} kcal/ración · {r.ingredients.length} ingredientes</span></span>
              <Icon name="right" size={16} />
            </button>
          ))}
          <button className="btn btn-primary mt-1" onClick={() => setEdit('new')}>+ Nueva receta</button>
        </div>
      )}
    </Sheet>
  );
}

const RECIPE_ICONS = ['🍲', '🥗', '🍝', '🍛', '🥘', '🍳', '🥪', '🌮', '🍕', '🍣', '🍜', '🥣', '🍗', '🐟', '🥦', '🍰'];

function RecipeForm({ data, recipe, onDone }: { data: HouseData; recipe?: Recipe; onDone: () => void }) {
  const [r, setR] = useState<Recipe>(() => recipe ?? { id: uid('rec'), householdId: data.household.id, name: '', icon: '🍲', servings: 4, ingredients: [] });
  const [picking, setPicking] = useState(false);
  const set = (p: Partial<Recipe>) => setR((x) => ({ ...x, ...p }));
  const setIng = (id: string, p: Partial<Ingredient>) => set({ ingredients: r.ingredients.map((i) => (i.id === id ? { ...i, ...p } : i)) });
  const n = recipeNutrients(r, allFoods(data));
  return (
    <div className="flex flex-col gap-1">
      <button className="text-sm underline self-start mb-2" onClick={onDone}>← Recetas</button>
      <Field label="Nombre"><input className="field" value={r.name} onChange={(e) => set({ name: e.target.value })} placeholder="Lentejas de la abuela" autoFocus={!recipe} /></Field>
      <div className="flex gap-1 flex-wrap mb-2">
        {RECIPE_ICONS.map((i) => <button key={i} className="w-9 h-9 rounded-xl text-xl" style={{ background: r.icon === i ? 'var(--brand-soft)' : 'transparent' }} onClick={() => set({ icon: i })} aria-label={`Icono ${i}`}>{i}</button>)}
      </div>
      <Field label="Salen (raciones)"><NumberInput className="field !w-24" value={r.servings} fallback={1} onValue={(servings) => set({ servings: Math.max(1, servings) })} /></Field>
      <Field label="Ingredientes (para la receta entera)">
        <ul className="flex flex-col gap-1.5">
          {r.ingredients.map((i) => (
            <li key={i.id} className="flex items-center gap-2">
              <span className="flex-1 min-w-0 truncate text-sm">{i.name}</span>
              <NumberInput className="field !w-20 !min-h-9 text-sm" value={i.amount} decimals fallback={1} onValue={(amount) => setIng(i.id, { amount })} aria-label={`Cantidad de ${i.name}`} />
              <select className="field !w-16 !min-h-9 text-sm !px-1" value={i.unit} onChange={(e) => setIng(i.id, { unit: e.target.value as Ingredient['unit'] })} aria-label="Unidad">
                <option value="g">g</option><option value="ml">ml</option><option value="ud">ud</option>
              </select>
              <button className="w-8 h-8 rounded-full flex items-center justify-center" aria-label={`Quitar ${i.name}`} onClick={() => set({ ingredients: r.ingredients.filter((x) => x.id !== i.id) })}><Icon name="x" size={16} /></button>
            </li>
          ))}
        </ul>
        <button className="btn btn-ghost w-full mt-2 !min-h-10 text-sm" onClick={() => setPicking(true)}><Icon name="plus" size={16} /> Ingrediente</button>
      </Field>
      {r.ingredients.length === 0 && (
        <Field label="O pon las kcal por ración a mano" hint="Si no quieres apuntar ingredientes.">
          <NumberInput className="field !w-28" value={r.kcalManual ?? 0} onValue={(kcalManual) => set({ kcalManual: kcalManual || undefined })} />
        </Field>
      )}
      <div className="panel p-3 text-sm my-2"><b>{n.kcal} kcal</b> por ración{n.protein != null && ` · ${n.protein} g proteína`}{!n.complete && r.ingredients.length > 0 && <span className="muted"> · algún ingrediente sin datos</span>}</div>
      <button className="btn btn-primary" disabled={!r.name.trim()} onClick={() => { upsert<Recipe>('recipes', { ...r, name: r.name.trim() }); onDone(); }}>Guardar receta</button>
      {recipe && <ConfirmButton className="btn btn-danger mt-2" onConfirm={() => { removeMany([{ coll: 'recipes', id: recipe.id }], `«${recipe.name}» borrada`); onDone(); }}><Icon name="trash" size={18} /> Borrar receta</ConfirmButton>}
      <FoodPicker open={picking} data={data} recipes={false} title="Ingrediente" onClose={() => setPicking(false)}
        onPick={(p) => p.kind === 'food' && set({ ingredients: [...r.ingredients, ingredientFrom(p.food, p.amount)] })} />
    </div>
  );
}

// ───────────── Hoy ─────────────

function useMe(data: HouseData, meId: string | null): [string | undefined, (id: string) => void, Member[]] {
  const people = eaters(data);
  const [sel, setSel] = useState<string | undefined>(meId ?? people[0]?.id);
  return [sel ?? meId ?? people[0]?.id, setSel, people];
}

function TodayTab({ data, today, meId }: { data: HouseData; today: string; meId: string | null }) {
  const [date, setDate] = useState(today);
  const [who, setWho, people] = useMe(data, meId);
  const [adding, setAdding] = useState<MealSlot | null>(null);
  const meals = (data.meals ?? []).filter((m) => m.date === date && who && m.memberIds.includes(who));
  const t = who ? dayTotals(data.meals ?? [], who, date) : undefined;
  const goal = who ? kcalTargetOf(data, who) : undefined;
  const pct = goal && t ? Math.min(1, t.eaten.kcal / goal) : 0;
  if (!who) return <p className="panel p-3 text-sm">Añade a alguien de la familia para apuntar comidas.</p>;
  const add = (p: Picked) => {
    if (!adding) return;
    const ex = (data.meals ?? []).find((m) => !m.planned && m.date === date && m.slot === adding && m.memberIds.length === 1 && m.memberIds[0] === who);
    const item = toItem(data, p);
    if (ex) upsert<Meal>('meals', { ...ex, items: [...ex.items, item] });
    else upsert<Meal>('meals', { id: uid('meal'), householdId: data.household.id, date, slot: adding, memberIds: [who], items: [item], planned: false });
  };
  return (
    <div className="flex flex-col gap-3">
      {!meId && people.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">{people.map((p) => <button key={p.id} className="chip text-sm shrink-0" aria-pressed={p.id === who} onClick={() => setWho(p.id)}><Avatar member={p} size={18} /> {p.name}</button>)}</div>
      )}
      <div className="flex items-center gap-2">
        <button className="w-10 h-10 rounded-full panel flex items-center justify-center" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}><Icon name="left" size={18} /></button>
        <div className="flex-1 text-center font-bold capitalize">{date === today ? 'Hoy' : dayLabel(date)}</div>
        <button className="w-10 h-10 rounded-full panel flex items-center justify-center" aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))}><Icon name="right" size={18} /></button>
      </div>
      {t && (
        <section className="card p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-bold mono">{t.eaten.kcal}</span>
            <span className="text-sm muted">{goal ? `de ${goal} kcal` : 'kcal comidas'}</span>
          </div>
          {goal && (
            <div className="h-3 rounded-full mt-2 overflow-hidden" style={{ background: 'var(--bg-deep)' }} role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Kcal del día">
              <div className="h-full rounded-full" style={{ width: `${pct * 100}%`, background: t.eaten.kcal > goal * 1.1 ? 'var(--sun)' : 'var(--brand)' }} />
            </div>
          )}
          <MacroBars t={t.eaten} target={who ? macroTargets(data, who) : undefined} />
          <div className="text-xs muted mt-2">Menú previsto del día: {t.planned.kcal} kcal</div>
          {!goal && meId === who && <p className="text-xs mt-1">Pon tu objetivo diario en <b>Progreso</b> para ver cuánto te queda.</p>}
          {goal && t.eaten.kcal <= goal && <p className="text-sm mt-1">Te quedan <b>{goal - t.eaten.kcal} kcal</b>.</p>}
        </section>
      )}
      {SLOTS.map((s) => {
        const here = meals.filter((m) => m.slot === s.id);
        return (
          <section key={s.id} className="card p-3">
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-bold">{s.icon} {s.label}{here.length > 0 && <span className="text-sm font-normal muted mono"> · {sumItems(here.filter((m) => m.eaten?.[who] !== 'no').flatMap((m) => m.items)).kcal} kcal</span>}</h3>
              <button className="text-sm font-semibold flex items-center gap-1" style={{ color: 'var(--brand)' }} onClick={() => setAdding(s.id)}><Icon name="plus" size={16} /> Añadir</button>
            </div>
            {here.length === 0 && <p className="text-sm muted">Nada apuntado.</p>}
            {here.map((m) => (
              <div key={m.id} className="py-1.5 flex flex-col gap-1.5">
                {m.items.map((it) => (
                  <div key={it.id} className={`flex items-center gap-2 text-[15px] ${m.eaten?.[who] === 'no' ? 'line-through muted' : ''}`}>
                    <span className="flex-1 min-w-0">
                      <span className="block truncate">{it.icon} {it.name} <span className="text-xs muted">{itemLabel(it)}</span></span>
                      <MacroLine i={it} />
                    </span>
                    <span className="mono text-sm">{it.kcal}</span>
                    {!m.planned && <button className="w-7 h-7 rounded-full flex items-center justify-center" aria-label={`Quitar ${it.name}`} onClick={() => { const items = m.items.filter((x) => x.id !== it.id); if (items.length) upsert<Meal>('meals', { ...m, items }); else remove('meals', m.id); }}><Icon name="x" size={14} /></button>}
                  </div>
                ))}
                {m.planned ? <EatenButtons meal={m} memberId={who} compact /> : <span className="text-xs muted">Fuera del menú</span>}
              </div>
            ))}
          </section>
        );
      })}
      <FoodPicker open={!!adding} data={data} onClose={() => setAdding(null)} onPick={add} title={adding ? `${slotOf(adding).label} · ${date === today ? 'hoy' : dayLabel(date)}` : ''} />
    </div>
  );
}

const MACROS: { key: 'protein' | 'carbs' | 'fat'; label: string; short: string; color: string }[] = [
  { key: 'protein', label: 'Proteína', short: 'P', color: '#c2553f' },
  { key: 'carbs', label: 'Hidratos', short: 'H', color: '#d9a13b' },
  { key: 'fat', label: 'Grasa', short: 'G', color: '#4f86b8' },
];
const g = (n?: number) => (n == null ? '–' : String(Math.round(n * 10) / 10).replace('.', ','));

/** «P 12 · H 30 · G 5» bajo cada alimento. */
function MacroLine({ i }: { i: Pick<MealItem, 'protein' | 'carbs' | 'fat'> }) {
  if (i.protein == null && i.carbs == null && i.fat == null) return null;
  return <span className="block text-[11px] muted whitespace-nowrap">{MACROS.map((m) => `${m.short} ${g(i[m.key])}`).join(' · ')}</span>;
}

/** Proteína, hidratos y grasa del día frente al objetivo. */
function MacroBars({ t, target }: { t: Totals; target?: ReturnType<typeof macroTargets> }) {
  return (
    <div className="mt-3 flex flex-col gap-2">
      {MACROS.map((m) => {
        const v = t[m.key];
        const goal = target?.[m.key];
        return (
          <div key={m.key}>
            <div className="flex justify-between text-sm">
              <span className="font-semibold">{m.label}</span>
              <span className="mono">{g(v)}{goal ? ` / ${goal}` : ''} g</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden mt-0.5" style={{ background: 'var(--bg-deep)' }}>
              <div className="h-full rounded-full" style={{ width: `${goal ? Math.min(100, (v / goal) * 100) : 0}%`, background: m.color }} />
            </div>
          </div>
        );
      })}
      {target?.estimated && <p className="text-xs muted">Objetivos orientativos a partir de tus kcal. Puedes poner los tuyos en Progreso → «Mi plan diario».</p>}
    </div>
  );
}

/** Reparto de las kcal en una barra: proteína, hidratos y grasa. */
function SplitBar({ t }: { t: Totals }) {
  const s = macroSplit(t);
  if (!s.protein && !s.carbs && !s.fat) return null;
  return (
    <div className="mt-3">
      <div className="h-3 rounded-full overflow-hidden flex" aria-label="Reparto de kcal">
        {MACROS.map((m) => <div key={m.key} style={{ width: `${s[m.key]}%`, background: m.color }} />)}
      </div>
      <div className="flex justify-between text-xs mt-1">
        {MACROS.map((m) => <span key={m.key}><span style={{ color: m.color }}>●</span> {m.label} {s[m.key]} %</span>)}
      </div>
    </div>
  );
}

// ───────────── Calcular (un plato) ─────────────

type PlateRow = { id: string; p: Picked };
const PLATE_KEY = 'houserhythm:plato';
const loadPlate = (): PlateRow[] => { try { return JSON.parse(localStorage.getItem(PLATE_KEY) || '[]'); } catch { return []; } };

/** Calculadora: pesa lo que vas a comer y ve kcal, proteína, hidratos y grasa. Se puede apuntar en «Hoy». */
function CalcTab({ data, today, meId, onLogged }: { data: HouseData; today: string; meId: string | null; onLogged: () => void }) {
  const [rows, setRows] = useState<PlateRow[]>(loadPlate);
  const [picking, setPicking] = useState(false);
  const [slot, setSlot] = useState<MealSlot>(() => {
    const h = new Date().getHours();
    return h < 12 ? 'desayuno' : h < 17 ? 'comida' : h < 20 ? 'merienda' : 'cena';
  });
  const [who, setWho, people] = useMe(data, meId);
  useEffect(() => { try { localStorage.setItem(PLATE_KEY, JSON.stringify(rows)); } catch { /* sin almacenamiento */ } }, [rows]);
  const items = rows.map((r) => ({ r, it: toItem(data, r.p) }));
  const total = sumItems(items.map((x) => x.it));
  const setAmount = (id: string, v: number) => setRows(rows.map((r) => r.id !== id ? r : { ...r, p: r.p.kind === 'food' ? { ...r.p, amount: v } : { ...r.p, servings: v } }));
  const log = () => {
    if (!who || !rows.length) return;
    upsert<Meal>('meals', { id: uid('meal'), householdId: data.household.id, date: today, slot, memberIds: [who], items: items.map((x) => x.it), planned: false });
    setRows([]);
    showToast(`Apuntado en ${slotOf(slot).label.toLowerCase()} de hoy`);
    onLogged();
  };
  return (
    <div className="flex flex-col gap-3">
      <section className="card p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-3xl font-bold mono">{total.kcal}</span>
          <span className="text-sm muted">kcal en el plato</span>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3 text-center">
          {MACROS.map((m) => (
            <div key={m.key} className="rounded-xl p-2" style={{ background: 'var(--bg-deep)' }}>
              <div className="text-lg font-bold mono" style={{ color: m.color }}>{g(total[m.key])} g</div>
              <div className="text-xs muted">{m.label}</div>
            </div>
          ))}
        </div>
        <SplitBar t={total} />
      </section>

      <section className="card p-3">
        <h3 className="font-bold mb-1">🍽️ Lo que vas a comer</h3>
        {rows.length === 0 && <p className="text-sm muted">Añade alimentos o recetas y pon cuánto: gramos, mililitros o unidades. Lo calculo al momento.</p>}
        <div className="flex flex-col">
          {items.map(({ r, it }) => {
            const per = r.p.kind === 'food' ? r.p.food.per : 'ración';
            const amount = r.p.kind === 'food' ? r.p.amount : r.p.servings;
            return (
              <div key={r.id} className="flex items-center gap-2 py-2 border-t line first:border-t-0">
                <div className="flex-1 min-w-0">
                  <div className="truncate text-[15px]">{it.icon} {it.name}</div>
                  <MacroLine i={it} />
                </div>
                <NumberInput className="field !w-[4.5rem] !min-h-9 text-right" value={amount} onValue={(v) => setAmount(r.id, v)} fallback={1} decimals aria-label={`Cantidad de ${it.name}`} />
                <span className="text-xs muted w-9">{per === 'ud' ? 'ud' : per === 'ración' ? 'rac.' : per}</span>
                <span className="mono text-sm w-12 text-right">{it.kcal}</span>
                <button className="w-7 h-7 rounded-full flex items-center justify-center" aria-label={`Quitar ${it.name}`} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}><Icon name="x" size={14} /></button>
              </div>
            );
          })}
        </div>
        <div className="flex gap-2 mt-2">
          <button className="btn btn-soft flex-1" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Añadir alimento</button>
          {rows.length > 0 && <button className="btn btn-ghost" onClick={() => setRows([])}>Vaciar</button>}
        </div>
      </section>

      {rows.length > 0 && who && (
        <section className="card p-3 flex flex-col gap-2">
          <h3 className="font-bold">Apuntarlo en hoy</h3>
          {!meId && people.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">{people.map((p) => <button key={p.id} className="chip text-sm shrink-0" aria-pressed={p.id === who} onClick={() => setWho(p.id)}><Avatar member={p} size={18} /> {p.name}</button>)}</div>
          )}
          <div className="flex gap-1.5 flex-wrap">
            {SLOTS.map((s) => <button key={s.id} className="chip text-sm" aria-pressed={slot === s.id} onClick={() => setSlot(s.id)}>{s.icon} {s.label}</button>)}
          </div>
          <button className="btn btn-primary" onClick={log}>Apuntar {total.kcal} kcal</button>
        </section>
      )}
      <FoodPicker open={picking} data={data} onClose={() => setPicking(false)} onPick={(p) => setRows([...rows, { id: uid('pl'), p }])} title="Añadir al plato" />
    </div>
  );
}

// ───────────── Progreso (privado) ─────────────

const MEASURES: { key: 'waist' | 'hip' | 'chest' | 'arm' | 'thigh'; label: string }[] = [
  { key: 'waist', label: 'Cintura' }, { key: 'hip', label: 'Cadera' }, { key: 'chest', label: 'Pecho' }, { key: 'arm', label: 'Brazo' }, { key: 'thigh', label: 'Muslo' },
];

function ProgressTab({ data, today, meId }: { data: HouseData; today: string; meId: string | null }) {
  const [logOpen, setLogOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [dietOpen, setDietOpen] = useState(false);
  if (!meId) return <p className="panel p-3 text-sm">El progreso es personal: entra con tu cuenta (o elige quién eres) para verlo.</p>;
  const mine = (data.body ?? []).filter((b) => b.memberId === meId);
  const logs = mine.filter((b) => b.kind === 'log').sort((a, b) => b.date.localeCompare(a.date));
  const goal = mine.find((b) => b.kind === 'goal');
  const me = data.members.find((m) => m.id === meId);
  const target = kcalTargetOf(data, meId);
  const weights = logs.filter((l) => l.weightKg).slice(0, 60).reverse();
  const last = weights[weights.length - 1];
  const first = weights[0];
  const avgs = [0, 1, 2, 3].map((i) => ({ week: addDays(startOf(today), -7 * i), ...weekAverage(data.meals ?? [], meId, addDays(startOf(today), -7 * i)) }));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs muted flex items-center gap-1.5">🔒 Tu peso, tus medidas y tu peso objetivo solo los ves tú. Las kcal de tu plan las ve la casa para organizar el menú.</p>
      <section className="card p-4">
        <div className="flex items-baseline justify-between">
          <h3 className="font-bold">Peso</h3>
          <button className="btn btn-primary !min-h-9 text-sm" onClick={() => setLogOpen(true)}><Icon name="plus" size={16} /> Apuntar</button>
        </div>
        {last ? (
          <>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-3xl font-bold mono">{String(last.weightKg).replace('.', ',')}</span><span className="muted">kg</span>
              {first && first !== last && <span className="text-sm muted">({last.weightKg! - first.weightKg! > 0 ? '+' : ''}{String(Math.round((last.weightKg! - first.weightKg!) * 10) / 10).replace('.', ',')} kg desde el {shortDate(first.date)})</span>}
            </div>
            <button className="text-sm mt-1 underline" onClick={() => setGoalOpen(true)}>{goal?.weightTarget ? `Objetivo: ${String(goal.weightTarget).replace('.', ',')} kg` : 'Poner peso objetivo'}</button>
            {weights.length > 1 && <WeightChart points={weights.map((w) => ({ date: w.date, v: w.weightKg! }))} target={goal?.weightTarget} />}
          </>
        ) : <p className="text-sm muted mt-2">Apunta tu peso cuando quieras. Una vez por semana, el mismo día y a la misma hora, es suficiente.</p>}
      </section>

      <section className="card p-4">
        <div className="flex items-baseline justify-between">
          <h3 className="font-bold">Mi plan diario</h3>
          <button className="text-sm underline" onClick={() => setDietOpen(true)}>{target ? 'Cambiar' : 'Ponerlo'}</button>
        </div>
        <p className="text-sm mt-1">{target ? <><b>{target} kcal</b> al día{me?.diet?.protein ? ` · ${me.diet.protein} g proteína` : ''}</> : 'Sin objetivo. Puedes calcularlo aproximado.'}</p>
        <div className="grid grid-cols-4 gap-2 mt-3">
          {avgs.map((a, i) => (
            <div key={a.week} className="panel p-2 text-center">
              <div className="text-[11px] muted">{i === 0 ? 'Esta sem.' : `Hace ${i}`}</div>
              <div className="font-bold mono text-sm">{a.avg || '–'}</div>
              <div className="text-[10px] muted">{a.days ? `media ${a.days} d` : 'sin datos'}</div>
            </div>
          ))}
        </div>
      </section>

      {logs.some((l) => MEASURES.some((m) => l[m.key])) && (
        <section className="card p-4">
          <h3 className="font-bold mb-2">Medidas (cm)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="muted text-left"><th className="font-semibold pr-2">Día</th>{MEASURES.map((m) => <th key={m.key} className="font-semibold pr-2">{m.label}</th>)}</tr></thead>
              <tbody>
                {logs.filter((l) => MEASURES.some((m) => l[m.key])).slice(0, 8).map((l) => (
                  <tr key={l.id}><td className="pr-2 py-1">{shortDate(l.date)}</td>{MEASURES.map((m) => <td key={m.key} className="mono pr-2">{l[m.key] ?? '–'}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {logs.length > 0 && (
        <details className="card p-4">
          <summary className="font-bold cursor-pointer">Historial ({logs.length})</summary>
          <ul className="flex flex-col gap-1 mt-2">
            {logs.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-sm">
                <span className="w-16">{shortDate(l.date)}</span>
                <span className="flex-1">{l.weightKg ? `${String(l.weightKg).replace('.', ',')} kg` : ''}{MEASURES.filter((m) => l[m.key]).map((m) => ` · ${m.label} ${l[m.key]}`).join('')}{l.note ? ` · ${l.note}` : ''}</span>
                <button className="w-7 h-7 rounded-full flex items-center justify-center" aria-label="Borrar" onClick={() => removeMany([{ coll: 'body', id: l.id }], 'Registro borrado')}><Icon name="trash" size={14} /></button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <BodyLogSheet open={logOpen} data={data} meId={meId} today={today} last={logs[0]} onClose={() => setLogOpen(false)} />
      <GoalSheet open={goalOpen} data={data} meId={meId} today={today} goal={goal} onClose={() => setGoalOpen(false)} />
      <DietSheet data={data} member={dietOpen ? me ?? null : null} onClose={() => setDietOpen(false)} />
    </div>
  );
}

function WeightChart({ points, target }: { points: { date: string; v: number }[]; target?: number }) {
  const W = 320, H = 120, P = 8;
  const vals = points.map((p) => p.v).concat(target ? [target] : []);
  const min = Math.min(...vals) - 0.5, max = Math.max(...vals) + 0.5;
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, points.length - 1);
  const y = (v: number) => H - P - ((v - min) * (H - 2 * P)) / Math.max(0.1, max - min);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full mt-3" role="img" aria-label={`Evolución del peso: de ${points[0].v} a ${points[points.length - 1].v} kg`}>
      {target && <line x1={P} x2={W - P} y1={y(target)} y2={y(target)} stroke="var(--sun)" strokeDasharray="4 4" strokeWidth="1.5" />}
      <polyline fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={points.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')} />
      {points.map((p, i) => <circle key={p.date + i} cx={x(i)} cy={y(p.v)} r="3" fill="var(--brand)" />)}
    </svg>
  );
}

function BodyLogSheet({ open, data, meId, today, last, onClose }: { open: boolean; data: HouseData; meId: string; today: string; last?: BodyEntry; onClose: () => void }) {
  const [e, setE] = useState<BodyEntry>(() => ({ id: uid('body'), householdId: data.household.id, memberId: meId, kind: 'log', date: today, weightKg: last?.weightKg }));
  useEffect(() => { if (open) setE({ id: uid('body'), householdId: data.household.id, memberId: meId, kind: 'log', date: today, weightKg: last?.weightKg }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<BodyEntry>) => setE((x) => ({ ...x, ...p }));
  return (
    <Sheet open={open} onClose={onClose} title="Apuntar peso y medidas">
      <div className="flex flex-col gap-1">
        <Field label="Día"><input type="date" className="field" value={e.date} onChange={(ev) => set({ date: ev.target.value || today })} /></Field>
        <Field label="Peso (kg)"><NumberInput className="field !w-32" value={e.weightKg ?? 0} decimals onValue={(weightKg) => set({ weightKg: weightKg || undefined })} /></Field>
        <details>
          <summary className="text-sm font-semibold cursor-pointer my-2">Medidas (opcional)</summary>
          <div className="grid grid-cols-2 gap-2">
            {MEASURES.map((m) => <Field key={m.key} label={`${m.label} (cm)`}><NumberInput className="field" value={e[m.key] ?? 0} decimals onValue={(v) => set({ [m.key]: v || undefined })} /></Field>)}
          </div>
        </details>
        <Field label="Nota (opcional)"><input className="field" value={e.note ?? ''} onChange={(ev) => set({ note: ev.target.value || undefined })} placeholder="Después de vacaciones…" /></Field>
        <button className="btn btn-primary mt-2" disabled={!e.weightKg && !MEASURES.some((m) => e[m.key])} onClick={() => { upsert<BodyEntry>('body', e); onClose(); }}>Guardar</button>
      </div>
    </Sheet>
  );
}

/** Peso objetivo (privado). */
function GoalSheet({ open, data, meId, today, goal, onClose }: { open: boolean; data: HouseData; meId: string; today: string; goal?: BodyEntry; onClose: () => void }) {
  const [wt, setWt] = useState(goal?.weightTarget ?? 0);
  useEffect(() => { if (open) setWt(goal?.weightTarget ?? 0); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet open={open} onClose={onClose} title="Peso objetivo">
      <div className="flex flex-col gap-1">
        <p className="text-sm muted">🔒 Solo lo ves tú.</p>
        <Field label="Peso objetivo (kg)"><NumberInput className="field !w-32" value={wt} decimals onValue={setWt} /></Field>
        <button className="btn btn-primary mt-2" onClick={() => {
          upsert<BodyEntry>('body', { ...(goal ?? { id: uid('bgoal'), householdId: data.household.id, memberId: meId, kind: 'goal' as const }), date: today, weightTarget: wt || undefined });
          onClose();
        }}>Guardar</button>
      </div>
    </Sheet>
  );
}

/** Calculadora orientativa de kcal para mantener o bajar poco a poco. */
function KcalCalc({ weight, onUse }: { weight?: number; onUse: (kcal: number) => void }) {
  const [calc, setCalc] = useState({ sex: 'f' as 'f' | 'm', age: 35, heightCm: 165, weightKg: weight ?? 65, activity: 1.375 });
  const maint = estimateKcal(calc);
  return (
    <details className="panel p-3 my-2">
      <summary className="text-sm font-semibold cursor-pointer">Calcularlo aproximado</summary>
      <div className="flex flex-col gap-1 mt-2">
        <Segmented value={calc.sex} onChange={(sex) => setCalc({ ...calc, sex })} options={[{ value: 'f', label: 'Mujer' }, { value: 'm', label: 'Hombre' }]} />
        <div className="grid grid-cols-3 gap-2">
          <Field label="Edad"><NumberInput className="field" value={calc.age} onValue={(age) => setCalc({ ...calc, age })} /></Field>
          <Field label="Altura (cm)"><NumberInput className="field" value={calc.heightCm} onValue={(heightCm) => setCalc({ ...calc, heightCm })} /></Field>
          <Field label="Peso (kg)"><NumberInput className="field" value={calc.weightKg} decimals onValue={(weightKg) => setCalc({ ...calc, weightKg })} /></Field>
        </div>
        <Field label="Actividad">
          <select className="field" value={calc.activity} onChange={(e) => setCalc({ ...calc, activity: Number(e.target.value) })}>
            <option value={1.2}>Poca (sentada casi todo el día)</option>
            <option value={1.375}>Ligera (camino o deporte 1-3 días)</option>
            <option value={1.55}>Moderada (deporte 3-5 días)</option>
            <option value={1.725}>Mucha (deporte casi a diario)</option>
          </select>
        </Field>
        <p className="text-sm">Para <b>mantener</b>: unas <b>{maint} kcal</b>. Para bajar poco a poco, unas {maint - 400}.</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-soft !min-h-9 text-sm" onClick={() => onUse(maint)}>Usar {maint}</button>
          <button className="btn btn-soft !min-h-9 text-sm" onClick={() => onUse(maint - 400)}>Usar {maint - 400}</button>
        </div>
        <p className="text-xs muted">Es una estimación general (Mifflin-St Jeor), no un consejo médico. Si hay alguna condición de salud, mejor preguntar a un médico o nutricionista.</p>
      </div>
    </details>
  );
}

/** Plan de comida de una persona: lo ve y lo puede cambiar cualquiera de la casa. */
export function DietSheet({ data, member, onClose }: { data: HouseData; member: Member | null; onClose: () => void }) {
  return (
    <Sheet open={!!member} onClose={onClose} title={member ? `Plan de ${member.name}` : ''}>
      {member && <DietForm key={member.id} data={data} member={member} onClose={onClose} />}
    </Sheet>
  );
}

function DietForm({ data, member, onClose }: { data: HouseData; member: Member; onClose: () => void }) {
  const [d, setD] = useState<DietPlan>(() => ({ ...(member.diet ?? {}), kcal: member.diet?.kcal ?? kcalTargetOf(data, member.id) }));
  const set = (p: Partial<DietPlan>) => setD((x) => ({ ...x, ...p }));
  const weight = (data.body ?? []).filter((b) => b.memberId === member.id && b.weightKg).sort((a, b) => b.date.localeCompare(a.date))[0]?.weightKg;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm muted mb-2">Lo ve toda la casa, para poder organizar el menú y que el organizador avise si faltan o sobran kcal. El peso y las medidas siguen siendo privados.</p>
      <Field label="Kcal al día"><NumberInput className="field !w-32" value={d.kcal ?? 0} onValue={(kcal) => set({ kcal: kcal || undefined })} /></Field>
      <KcalCalc weight={weight} onUse={(kcal) => set({ kcal })} />
      <Field label="Gramos al día (opcional)">
        <div className="grid grid-cols-3 gap-2">
          <label className="text-xs font-semibold">Proteína<NumberInput className="field mt-1" value={d.protein ?? 0} onValue={(protein) => set({ protein: protein || undefined })} /></label>
          <label className="text-xs font-semibold">Hidratos<NumberInput className="field mt-1" value={d.carbs ?? 0} onValue={(carbs) => set({ carbs: carbs || undefined })} /></label>
          <label className="text-xs font-semibold">Grasa<NumberInput className="field mt-1" value={d.fat ?? 0} onValue={(fat) => set({ fat: fat || undefined })} /></label>
        </div>
      </Field>
      <Field label="No come / alergias"><input className="field" value={d.avoid ?? ''} onChange={(e) => set({ avoid: e.target.value || undefined })} placeholder="Sin lactosa, no le gusta el pescado" /></Field>
      <Field label="Notas"><input className="field" value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} placeholder="Cena ligera los días de gimnasio" /></Field>
      <button className="btn btn-primary mt-2" onClick={() => { upsert<Member>('members', { ...member, diet: d }); onClose(); }}>Guardar plan</button>
    </div>
  );
}

/** Para «Ahora»: comidas del menú de hoy ya pasadas y sin marcar. */
export function MealCheckCard({ meals, memberId }: { meals: Meal[]; memberId: string }) {
  return (
    <section className="card p-4">
      <h3 className="font-bold">🍽️ ¿Has cumplido el menú?</h3>
      <div className="flex flex-col gap-3 mt-2">
        {meals.map((m) => (
          <div key={m.id}>
            <div className="text-sm font-semibold">{slotOf(m.slot).icon} {slotOf(m.slot).label}: <span className="font-normal">{m.items.map((i) => i.name).join(', ')}</span></div>
            <div className="mt-1.5"><EatenButtons meal={m} memberId={memberId} compact /></div>
          </div>
        ))}
      </div>
    </section>
  );
}
