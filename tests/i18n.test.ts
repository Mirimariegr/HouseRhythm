import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { EN } from '../src/i18n/en';
import { NB } from '../src/i18n/nb';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? (f === 'i18n' ? [] : files(p)) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

/** Todos los textos que pasan por t('…') / tx('…') en el código. */
function keys(): string[] {
  const out = new Set<string>();
  for (const p of files('src')) {
    const src = readFileSync(p, 'utf8');
    for (const m of src.matchAll(/(?<![\w.])tx?\(\s*'((?:[^'\\]|\\.)*)'/g)) out.add(new Function(`return '${m[1]}'`)() as string);
  }
  return [...out];
}

const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('traducciones', () => {
  const all = keys();
  it('encuentra los textos', () => expect(all.length).toBeGreaterThan(500));
  for (const [name, dict] of [['inglés', EN], ['noruego', NB]] as const) {
    it(`todo está en ${name}`, () => {
      expect(all.filter((k) => !(k in dict))).toEqual([]);
    });
    it(`las variables cuadran en ${name}`, () => {
      expect(Object.entries(dict).filter(([k, v]) => vars(k).join() !== vars(v).join())).toEqual([]);
    });
  }
});
