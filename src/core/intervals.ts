export interface Interval {
  start: number;
  end: number;
  label?: string;
  /** Ocupado, pero se puede interrumpir un rato (trabajo en casa). */
  soft?: boolean;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

export function firstOverlap(list: Interval[], x: Interval): Interval | undefined {
  return list.find((i) => overlaps(i, x));
}

/** Huecos libres dentro de [from, to] dados los intervalos ocupados (ampliados con margen). */
export function freeGaps(busy: Interval[], from: number, to: number, buffer = 0): Interval[] {
  const sorted = busy
    .map((b) => ({ start: b.start - buffer, end: b.end + buffer }))
    .filter((b) => b.end > from && b.start < to)
    .sort((a, b) => a.start - b.start);
  const gaps: Interval[] = [];
  let cursor = from;
  for (const b of sorted) {
    if (b.start > cursor) gaps.push({ start: cursor, end: Math.min(b.start, to) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= to) break;
  }
  if (cursor < to) gaps.push({ start: cursor, end: to });
  return gaps.filter((g) => g.end > g.start);
}

export function ceilTo(n: number, step: number): number {
  return Math.ceil(n / step) * step;
}
