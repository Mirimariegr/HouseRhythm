import { describe, expect, it } from 'vitest';
import { itemsFor, progressFor, toggleItem } from '../src/core/checklist';
import type { Commitment } from '../src/core/model';
import { commitment } from './helpers';

const work = (mode: 'reset' | 'carry'): Commitment => commitment('rel', 'mir', '2026-12-07', '09:00', '13:00', {
  title: 'Reliotek', repeatWeekly: true, weekdays: [1, 2, 3], checklistMode: mode,
  checklist: [{ id: 'a', text: 'Correo', done: false }, { id: 'b', text: 'Informe', done: false }],
});

describe('checklist de un plan que se repite', () => {
  it('«se reinicia cada vez»: lo marcado el lunes no sale marcado el martes', () => {
    const c = work('reset');
    const after = { ...c, checklist: toggleItem(c, 'a', '2026-12-07') };
    expect(progressFor(after, '2026-12-07')).toEqual([1, 2]);
    expect(progressFor(after, '2026-12-08')).toEqual([0, 2]);
  });
  it('«pendientes que se arrastran»: lo tachado el lunes ya no sale el martes; lo que no, sigue', () => {
    const c = work('carry');
    const after = { ...c, checklist: toggleItem(c, 'a', '2026-12-07') };
    expect(progressFor(after, '2026-12-07')).toEqual([1, 2]);
    expect(itemsFor(after, '2026-12-08').map((s) => s.item.text)).toEqual(['Informe']);
  });
  it('un pendiente añadido el martes no aparece el lunes y sale como arrastrado el miércoles', () => {
    const c = work('carry');
    const withNew = { ...c, checklist: [...c.checklist!, { id: 'n', text: 'Llamar', done: false, addedOn: '2026-12-08' }] };
    expect(itemsFor(withNew, '2026-12-07').some((s) => s.item.id === 'n')).toBe(false);
    expect(itemsFor(withNew, '2026-12-09').find((s) => s.item.id === 'n')?.carried).toBe(true);
  });
});
