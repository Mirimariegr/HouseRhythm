import type { Unit } from '../core/model';
import { UNIT_LABEL, UNIT_STEP, UNITS } from '../core/shopping';

/** Cantidad con botones − / + y la unidad al lado. */
export function AmountInput({ amount, unit, onChange, compact }: { amount: number; unit: Unit; onChange: (amount: number, unit: Unit) => void; compact?: boolean }) {
  const step = UNIT_STEP[unit];
  const round = (n: number) => Math.round(n * 100) / 100;
  const h = compact ? 'h-8' : 'h-10';
  return (
    <span className="inline-flex items-center gap-1 shrink-0">
      <button type="button" className={`${h} w-8 rounded-full panel flex items-center justify-center font-bold`} aria-label="Menos"
        onClick={() => onChange(Math.max(step, round(amount - step)), unit)}>−</button>
      <input type="number" inputMode="decimal" min={0} step="any" aria-label="Cantidad" value={amount}
        className={`${h} w-14 text-center rounded-lg border line bg-[var(--card)] mono text-sm`}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0), unit)} />
      <button type="button" className={`${h} w-8 rounded-full panel flex items-center justify-center font-bold`} aria-label="Más"
        onClick={() => onChange(round(amount + step), unit)}>+</button>
      <select aria-label="Unidad" value={unit} className={`${h} rounded-lg border line bg-[var(--card)] text-sm px-1`}
        onChange={(e) => {
          const u = e.target.value as Unit;
          const conv = unit === 'kg' && u === 'g' ? amount * 1000 : unit === 'g' && u === 'kg' ? amount / 1000 : unit === 'l' && u === 'ml' ? amount * 1000 : unit === 'ml' && u === 'l' ? amount / 1000 : amount;
          onChange(round(conv), u);
        }}>
        {UNITS.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
      </select>
    </span>
  );
}

/** Color estable para cada tienda (gráficos). */
export function storeColor(name: string): string {
  const palette = ['#3d7ea6', '#c8553d', '#2f8f83', '#8e5bb5', '#d49a2a', '#c2577f', '#7a9e3b', '#5b6b7a'];
  let h = 0;
  for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}
