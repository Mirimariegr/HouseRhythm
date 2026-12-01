import { es } from './es';
import { weekday } from '../core/time';

export const S = es;

export function dayLabel(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${S.weekdaysLong[weekday(date)]} ${d} ${S.months[m - 1]}`;
}

export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${S.months[m - 1]}`;
}
