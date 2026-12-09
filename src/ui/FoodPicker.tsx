import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Food, HouseData, Recipe } from '../core/model';
import { allFoods, fromOpenFoodFacts, nutrientsOf, recipeNutrients, searchFoods } from '../core/food';
import { uid } from '../core/ids';
import { upsert } from '../store';
import { Field, Segmented, Sheet } from './controls';
import { Icon } from './icons';
import { NumberInput } from './NumberInput';

export type Picked = { kind: 'food'; food: Food; amount: number } | { kind: 'recipe'; recipe: Recipe; servings: number };

export const SECTIONS = ['Fruta y verdura', 'Carne y pescado', 'Lácteos y huevos', 'Despensa', 'Panadería', 'Congelados', 'Bebidas', 'Otros'];
const OFF_FIELDS = 'code,product_name,product_name_es,brands,nutriments,serving_quantity,serving_size,quantity';
const unitLabel = (per: Food['per']) => (per === 'ud' ? 'ud' : per);

/** Guarda en la casa un alimento que viene de fuera (Open Food Facts) o creado a mano. */
export function rememberFood(data: HouseData, food: Food) {
  if (food.source === 'base') return;
  if (!(data.foods ?? []).some((f) => f.id === food.id)) upsert<Food>('foods', { ...food, householdId: data.household.id });
}

/** Buscar y elegir un alimento o receta, con la cantidad. */
export function FoodPicker({ open, data, onClose, onPick, recipes = true, title = 'Añadir comida', extra }: {
  open: boolean; data: HouseData; onClose: () => void; onPick: (p: Picked) => void; recipes?: boolean; title?: string; extra?: ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open && extra}
      {open && <Picker data={data} onPick={(p) => { onPick(p); onClose(); }} recipes={recipes} />}
    </Sheet>
  );
}

type Step = { s: 'search' } | { s: 'food'; food: Food } | { s: 'recipe'; recipe: Recipe } | { s: 'create'; name?: string; barcode?: string } | { s: 'scan' };

function Picker({ data, onPick, recipes }: { data: HouseData; onPick: (p: Picked) => void; recipes: boolean }) {
  const [step, setStep] = useState<Step>({ s: 'search' });
  const [q, setQ] = useState('');
  if (step.s === 'food') return <FoodAmount food={step.food} onBack={() => setStep({ s: 'search' })} onDone={(amount) => { rememberFood(data, step.food); onPick({ kind: 'food', food: step.food, amount }); }} />;
  if (step.s === 'recipe') return <RecipeAmount data={data} recipe={step.recipe} onBack={() => setStep({ s: 'search' })} onDone={(servings) => onPick({ kind: 'recipe', recipe: step.recipe, servings })} />;
  if (step.s === 'create') return <FoodForm data={data} initial={{ name: step.name, barcode: step.barcode }} onCancel={() => setStep({ s: 'search' })} onSaved={(food) => setStep({ s: 'food', food })} />;
  if (step.s === 'scan') return <Scanner data={data} onCancel={() => setStep({ s: 'search' })} onFound={(food) => setStep({ s: 'food', food })} onMissing={(barcode) => setStep({ s: 'create', barcode })} />;
  return <Search data={data} q={q} setQ={setQ} recipes={recipes} onFood={(food) => setStep({ s: 'food', food })} onRecipe={(recipe) => setStep({ s: 'recipe', recipe })}
    onCreate={() => setStep({ s: 'create', name: q })} onScan={() => setStep({ s: 'scan' })} />;
}

function Search({ data, q, setQ, recipes, onFood, onRecipe, onCreate, onScan }: {
  data: HouseData; q: string; setQ: (v: string) => void; recipes: boolean;
  onFood: (f: Food) => void; onRecipe: (r: Recipe) => void; onCreate: () => void; onScan: () => void;
}) {
  const foods = useMemo(() => allFoods(data), [data]);
  const local = useMemo(() => searchFoods(foods, q, 25), [foods, q]);
  const recs = useMemo(() => {
    if (!recipes) return [];
    const w = q.trim().toLowerCase();
    return (data.recipes ?? []).filter((r) => !w || r.name.toLowerCase().includes(w)).slice(0, 8);
  }, [data.recipes, q, recipes]);
  const [web, setWeb] = useState<{ state: 'idle' | 'loading' | 'done' | 'error'; items: Food[] }>({ state: 'idle', items: [] });
  useEffect(() => setWeb({ state: 'idle', items: [] }), [q]);
  const searchWeb = async () => {
    setWeb({ state: 'loading', items: [] });
    try {
      const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q.trim())}&search_simple=1&action=process&json=1&page_size=24&fields=${OFF_FIELDS}`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { products?: Parameters<typeof fromOpenFoodFacts>[0][] };
      const items = (j.products ?? []).map((p) => fromOpenFoodFacts(p, data.household.id)).filter((f): f is Food => !!f);
      setWeb({ state: 'done', items });
    } catch {
      setWeb({ state: 'error', items: [] });
    }
  };
  const foodRow = (f: Food) => (
    <button key={f.id} className="card p-2.5 text-left flex items-center gap-3 w-full" onClick={() => onFood(f)}>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold truncate">{f.name}{f.brand && <span className="muted font-normal"> · {f.brand}</span>}</span>
        <span className="block text-xs muted">{f.kcal} kcal / {f.per === 'ud' ? 'unidad' : `100 ${f.per}`}{f.portionName ? ` · ${f.portionName}` : ''}</span>
      </span>
      <Icon name="right" size={16} />
    </button>
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input className="field flex-1" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={recipes ? 'Lentejas, yogur, pan…' : 'Busca un alimento'} aria-label="Buscar" />
        <button className="btn btn-soft !px-3" onClick={onScan} aria-label="Escanear código de barras">▥ <span className="hidden min-[380px]:inline">Escanear</span></button>
      </div>
      {recs.length > 0 && (
        <section>
          <h4 className="text-xs font-bold muted uppercase tracking-wide mb-1.5">Vuestras recetas</h4>
          <div className="flex flex-col gap-1.5">
            {recs.map((r) => {
              const n = recipeNutrients(r, allFoods(data));
              return (
                <button key={r.id} className="card p-2.5 text-left flex items-center gap-3" onClick={() => onRecipe(r)}>
                  <span className="text-xl">{r.icon ?? '🍲'}</span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold truncate">{r.name}</span><span className="block text-xs muted">{n.kcal} kcal / ración</span></span>
                  <Icon name="right" size={16} />
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section>
        <h4 className="text-xs font-bold muted uppercase tracking-wide mb-1.5">Alimentos</h4>
        <div className="flex flex-col gap-1.5">
          {local.map(foodRow)}
          {local.length === 0 && <p className="text-sm muted">No está en vuestros alimentos.</p>}
        </div>
      </section>
      {q.trim().length >= 2 && (
        <section>
          {web.state === 'idle' && <button className="btn btn-ghost w-full" onClick={searchWeb}>🌍 Buscar «{q.trim()}» en Open Food Facts</button>}
          {web.state === 'loading' && <p className="text-sm muted text-center">Buscando en Open Food Facts…</p>}
          {web.state === 'error' && <p className="text-sm conflict">No se ha podido buscar ahora. Prueba otra vez o créalo a mano.</p>}
          {web.state === 'done' && (
            <>
              <h4 className="text-xs font-bold muted uppercase tracking-wide mb-1.5">Open Food Facts (con marca)</h4>
              <div className="flex flex-col gap-1.5">
                {web.items.map(foodRow)}
                {web.items.length === 0 && <p className="text-sm muted">Sin resultados.</p>}
              </div>
            </>
          )}
        </section>
      )}
      <button className="btn btn-ghost" onClick={onCreate}><Icon name="plus" size={18} /> Crear alimento a mano</button>
    </div>
  );
}

function FoodAmount({ food, onBack, onDone }: { food: Food; onBack: () => void; onDone: (amount: number) => void }) {
  const presets = food.per === 'ud' ? [1, 2, 3] : [50, 100, 150, 200];
  const [amount, setAmount] = useState(food.portion ?? (food.per === 'ud' ? 1 : 100));
  const n = nutrientsOf(food, amount);
  return (
    <div className="flex flex-col gap-3">
      <button className="text-sm underline self-start" onClick={onBack}>← Volver</button>
      <div>
        <div className="font-bold text-lg">{food.name}{food.brand && <span className="muted font-normal"> · {food.brand}</span>}</div>
        <div className="text-sm muted">{food.kcal} kcal / {food.per === 'ud' ? 'unidad' : `100 ${food.per}`}</div>
      </div>
      <div className="flex gap-1.5 flex-wrap">
        {food.portion && <button className="chip text-sm" aria-pressed={amount === food.portion} onClick={() => setAmount(food.portion!)}>{food.portionName ?? 'Ración'} ({food.portion} {unitLabel(food.per)})</button>}
        {presets.filter((p) => p !== food.portion).map((p) => <button key={p} className="chip text-sm" aria-pressed={amount === p} onClick={() => setAmount(p)}>{p} {unitLabel(food.per)}</button>)}
      </div>
      <div className="flex items-center gap-2">
        <NumberInput className="field !w-28" value={amount} onValue={setAmount} fallback={1} decimals aria-label="Cantidad" />
        <span className="muted">{food.per === 'ud' ? 'unidades' : food.per}</span>
      </div>
      <div className="panel p-3 flex justify-between text-sm">
        <b className="text-base">{n.kcal} kcal</b>
        <span className="muted">{n.protein ?? '–'} g prot · {n.carbs ?? '–'} g hidr · {n.fat ?? '–'} g grasa</span>
      </div>
      <button className="btn btn-primary" disabled={!(amount > 0)} onClick={() => onDone(amount)}>Añadir</button>
    </div>
  );
}

function RecipeAmount({ data, recipe, onBack, onDone }: { data: HouseData; recipe: Recipe; onBack: () => void; onDone: (servings: number) => void }) {
  const [servings, setServings] = useState(1);
  const n = recipeNutrients(recipe, allFoods(data));
  return (
    <div className="flex flex-col gap-3">
      <button className="text-sm underline self-start" onClick={onBack}>← Volver</button>
      <div className="font-bold text-lg">{recipe.icon ?? '🍲'} {recipe.name}</div>
      <Field label="Raciones por persona">
        <div className="flex gap-1.5">
          {[0.5, 1, 1.5, 2].map((s) => <button key={s} className="chip" aria-pressed={servings === s} onClick={() => setServings(s)}>{String(s).replace('.', ',')}</button>)}
        </div>
      </Field>
      <div className="panel p-3 text-sm"><b className="text-base">{Math.round(n.kcal * servings)} kcal</b> <span className="muted">por persona</span></div>
      <button className="btn btn-primary" onClick={() => onDone(servings)}>Añadir</button>
    </div>
  );
}

/** Crear o editar un alimento propio. */
export function FoodForm({ data, initial, onCancel, onSaved }: { data: HouseData; initial?: Partial<Food>; onCancel: () => void; onSaved: (f: Food) => void }) {
  const [f, setF] = useState<Food>(() => ({
    id: uid('food'), householdId: data.household.id, name: '', kcal: 0, per: 'g', category: 'Otros', source: 'own', ...Object.fromEntries(Object.entries(initial ?? {}).filter(([, v]) => v != null)),
  }));
  const set = (p: Partial<Food>) => setF((x) => ({ ...x, ...p }));
  const save = () => {
    const food = { ...f, name: f.name.trim() };
    upsert<Food>('foods', food);
    onSaved(food);
  };
  return (
    <div className="flex flex-col gap-1">
      <button className="text-sm underline self-start mb-2" onClick={onCancel}>← Volver</button>
      {f.barcode && <p className="text-sm muted mb-2">Código {f.barcode}: no está en Open Food Facts. Míralo en la etiqueta y apúntalo una vez; la próxima vez saldrá solo.</p>}
      <Field label="Nombre"><input className="field" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Yogur de coco" autoFocus /></Field>
      <Field label="Marca (opcional)"><input className="field" value={f.brand ?? ''} onChange={(e) => set({ brand: e.target.value || undefined })} /></Field>
      <Field label="Los datos de la etiqueta son…">
        <Segmented value={f.per} onChange={(per) => set({ per })} options={[{ value: 'g', label: 'Por 100 g' }, { value: 'ml', label: 'Por 100 ml' }, { value: 'ud', label: 'Por unidad' }]} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Kcal"><NumberInput className="field" value={f.kcal} onValue={(kcal) => set({ kcal })} decimals /></Field>
        <Field label="Proteína (g)"><NumberInput className="field" value={f.protein ?? 0} onValue={(protein) => set({ protein })} decimals /></Field>
        <Field label="Hidratos (g)"><NumberInput className="field" value={f.carbs ?? 0} onValue={(carbs) => set({ carbs })} decimals /></Field>
        <Field label="Grasa (g)"><NumberInput className="field" value={f.fat ?? 0} onValue={(fat) => set({ fat })} decimals /></Field>
      </div>
      {f.per !== 'ud' && (
        <div className="grid grid-cols-2 gap-2">
          <Field label={`Ración típica (${f.per})`}><NumberInput className="field" value={f.portion ?? 0} onValue={(portion) => set({ portion: portion || undefined })} /></Field>
          <Field label="Se llama"><input className="field" value={f.portionName ?? ''} onChange={(e) => set({ portionName: e.target.value || undefined })} placeholder="1 vaso" /></Field>
        </div>
      )}
      <Field label="Sección de la compra">
        <select className="field" value={f.category ?? 'Otros'} onChange={(e) => set({ category: e.target.value })}>
          {SECTIONS.map((s) => <option key={s}>{s}</option>)}
        </select>
      </Field>
      <button className="btn btn-primary mt-2" disabled={!f.name.trim() || !(f.kcal >= 0)} onClick={save}>Guardar alimento</button>
    </div>
  );
}

/** Escanear un código de barras con la cámara y buscarlo en Open Food Facts. */
function Scanner({ data, onCancel, onFound, onMissing }: { data: HouseData; onCancel: () => void; onFound: (f: Food) => void; onMissing: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('Apunta al código de barras…');
  const [manual, setManual] = useState('');
  const done = useRef(false);
  const lookup = async (code: string) => {
    if (done.current) return;
    done.current = true;
    const known = (data.foods ?? []).find((f) => f.barcode === code);
    if (known) return onFound(known);
    setMsg(`Buscando ${code}…`);
    try {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
      const j = (await r.json()) as { status?: number; product?: Parameters<typeof fromOpenFoodFacts>[0] };
      const food = j.status === 1 && j.product ? fromOpenFoodFacts({ ...j.product, code }, data.household.id) : null;
      if (food) onFound(food);
      else onMissing(code);
    } catch {
      onMissing(code);
    }
  };
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stop || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
        const Native = (window as unknown as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector;
        const Ctor = Native ?? ((await import('barcode-detector/pure')).BarcodeDetector as unknown as new (o: object) => Detector);
        const det = new Ctor({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        timer = setInterval(async () => {
          if (!video.current || done.current) return;
          try {
            const codes = await det.detect(video.current);
            if (codes[0]?.rawValue) void lookup(codes[0].rawValue);
          } catch { /* siguiente fotograma */ }
        }, 350);
      } catch {
        setMsg('No se puede usar la cámara aquí. Escribe el número del código de barras.');
      }
    })();
    return () => { stop = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="flex flex-col gap-3">
      <button className="text-sm underline self-start" onClick={onCancel}>← Volver</button>
      <video ref={video} className="w-full rounded-2xl aspect-[4/3] object-cover" style={{ background: 'var(--bg-deep)' }} muted playsInline />
      <p className="text-sm muted text-center">{msg}</p>
      <div className="flex gap-2">
        <input className="field flex-1 mono" inputMode="numeric" value={manual} onChange={(e) => setManual(e.target.value.replace(/\D/g, ''))} placeholder="8410000000000" aria-label="Número del código de barras" />
        <button className="btn btn-primary" disabled={manual.length < 8} onClick={() => { done.current = false; void lookup(manual); }}>Buscar</button>
      </div>
    </div>
  );
}
