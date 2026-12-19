import { es, type Strings } from './es';
import { en, EN } from './en';
import { nb, NB } from './nb';
import { lang } from './lang';
import { weekday } from '../core/time';

export { lang, LANGS, setLang, hasChosenLang, type Lang } from './lang';

export const S: Strings = lang === 'en' ? en : lang === 'nb' ? nb : es;
const DICT: Record<string, string> | null = lang === 'en' ? EN : lang === 'nb' ? NB : null;

/**
 * Traduce un texto escrito en español. Las variables van entre llaves: t('Hace {n} días', { n: 3 }).
 * Si falta la traducción, se queda en español (mejor eso que un hueco).
 */
export function t(es: string, vars?: Record<string, string | number | null | undefined>): string {
  let out = (DICT && DICT[es]) || es;
  if (vars) for (const k in vars) out = out.split(`{${k}}`).join(String(vars[k] ?? ''));
  return out;
}

export function dayLabel(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return lang === 'en' ? `${S.weekdaysLong[weekday(date)]} ${d} ${S.months[m - 1]}` : lang === 'nb' ? `${S.weekdaysLong[weekday(date)]} ${d}. ${S.months[m - 1]}` : `${S.weekdaysLong[weekday(date)]} ${d} ${S.months[m - 1]}`;
}

export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return lang === 'nb' ? `${d}. ${S.months[m - 1]}` : `${d} ${S.months[m - 1]}`;
}
