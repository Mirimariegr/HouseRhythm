import { describe, expect, it } from 'vitest';
import { parseChore, guessKind } from '../src/core/choreParse';
import type { Member } from '../src/core/model';

const m = (id: string, name: string) => ({ id, name, kind: 'person' }) as Member;
const fam = [m('mi', 'Miranda'), m('cr', 'Cristian')];

describe('parseChore', () => {
  it('frecuencia y persona', () => {
    const p = parseChore('basura cada 2 días Cristian', fam);
    expect(p).toMatchObject({ title: 'Basura', icon: '🗑️', freq: { type: 'days', n: 2 }, owner: 'fixed', assigneeId: 'cr', said: { freq: true, who: true } });
  });
  it('días de la semana y turnos', () => {
    const p = parseChore('Limpiar el baño los sábados por turnos', fam);
    expect(p).toMatchObject({ title: 'Limpiar el baño', icon: '🛁', effort: 3, freq: { type: 'weekdays', days: [6] }, owner: 'rotate' });
  });
  it('varios días y dos personas → turnos entre ellas', () => {
    const p = parseChore('regar las plantas lunes y jueves Miranda y Cristian', fam);
    expect(p).toMatchObject({ title: 'Regar las plantas', freq: { type: 'weekdays', days: [1, 4] }, owner: 'rotate', candidates: ['mi', 'cr'] });
  });
  it('sin frecuencia usa lo típico', () => {
    const p = parseChore('Sacar la basura', fam);
    expect(p).toMatchObject({ title: 'Sacar la basura', freq: { type: 'days', n: 2 }, said: { freq: false, who: false } });
    expect(p.owner).toBeUndefined();
  });
  it('palabras y semanas', () => {
    expect(parseChore('cambiar sábanas cada dos semanas', fam).freq).toEqual({ type: 'days', n: 14 });
    expect(parseChore('limpiar la nevera una vez al mes', fam)).toMatchObject({ title: 'Limpiar la nevera', freq: { type: 'months', n: 1 } });
    expect(parseChore('aspirar 2 veces por semana', fam).freq).toEqual({ type: 'days', n: 4 });
    expect(parseChore('fregar a diario', fam)).toMatchObject({ title: 'Fregar', freq: { type: 'days', n: 1 } });
  });
  it('inglés y noruego', () => {
    expect(parseChore('take out the trash every 3 days Cristian', fam)).toMatchObject({ title: 'Take out the trash', icon: '🗑️', freq: { type: 'days', n: 3 }, assigneeId: 'cr' });
    expect(parseChore('støvsuge hver uke på omgang', fam)).toMatchObject({ title: 'Støvsuge', icon: '🧹', freq: { type: 'days', n: 7 }, owner: 'rotate' });
    expect(parseChore('vaske badet på lørdager', fam)).toMatchObject({ title: 'Vaske badet', freq: { type: 'weekdays', days: [6] } });
  });
  it('la compra lleva lista', () => {
    expect(parseChore('hacer la compra los viernes', fam)).toMatchObject({ title: 'Hacer la compra', shopping: true, freq: { type: 'weekdays', days: [5] } });
  });
  it('no confunde palabras', () => {
    expect(guessKind('Cargar el móvil').icon).toBe('🧹');
    expect(guessKind('Catálogo').icon).toBe('🧹');
  });
});
