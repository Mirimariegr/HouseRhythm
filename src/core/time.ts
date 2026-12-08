import type { DateStr, Time } from './model';

export const DAY_MIN = 24 * 60;

export function toMin(t: Time): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) throw new Error(`Hora no válida: ${t}`);
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 24 || mm > 59 || (h === 24 && mm > 0)) throw new Error(`Hora no válida: ${t}`);
  return h * 60 + mm;
}

export function isValidTime(t: string): boolean {
  try {
    toMin(t);
    return true;
  } catch {
    return false;
  }
}

export function fmt(min: number): Time {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parse(d: DateStr): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

function format(d: Date): DateStr {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: DateStr, n: number): DateStr {
  const x = parse(d);
  x.setUTCDate(x.getUTCDate() + n);
  return format(x);
}

/** 0 = domingo … 6 = sábado */
export function weekday(d: DateStr): number {
  return parse(d).getUTCDay();
}

export function startOfWeek(d: DateStr, weekStartsOn = 1): DateStr {
  const diff = (weekday(d) - weekStartsOn + 7) % 7;
  return addDays(d, -diff);
}

export function daysBetween(a: DateStr, b: DateStr): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}

export function weekDates(weekStart: DateStr): DateStr[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** Fecha y minuto actuales en la zona horaria de la casa. */
export function nowIn(timezone: string, at: Date = new Date()): { date: DateStr; min: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    min: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Instante UTC de una fecha y minuto en la zona horaria de la casa (respeta el cambio de hora). */
export function localToUtc(date: DateStr, min: number, timezone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const naive = Date.UTC(y, m - 1, d, Math.floor(min / 60), min % 60);
  let t = naive;
  for (let i = 0; i < 2; i++) {
    const seen = nowIn(timezone, new Date(t));
    const [sy, sm, sd] = seen.date.split('-').map(Number);
    const seenNaive = Date.UTC(sy, sm - 1, sd, Math.floor(seen.min / 60), seen.min % 60);
    t += naive - seenNaive;
  }
  return new Date(t);
}

/** Primer día igual o posterior a `date` que cae en uno de `weekdays` (vacío = cualquiera). */
export function firstOnOrAfter(date: DateStr, weekdays: number[]): DateStr {
  if (!weekdays.length) return date;
  for (let i = 0; i < 7; i++) {
    const d = addDays(date, i);
    if (weekdays.includes(weekday(d))) return d;
  }
  return date;
}
