import type { Commitment, DateStr, ScheduledBlock } from '../model';
import { t } from '../../i18n';
import { addDays, daysBetween, DAY_MIN, toMin, weekday } from '../time';
import { overlaps } from '../intervals';
import { defaultIcon } from '../library';
import { assignCaregiver } from './assignCaregiver';
import { memberName, occupy, type DayCtx, type PlanCtx } from './context';

export function commitmentOccursOn(c: Commitment, date: DateStr): boolean {
  if (c.skipDates?.includes(date)) return false;
  // Con días marcados, solo esos días: la fecha «Desde» no cuenta si ese día no está marcado.
  if (c.repeatWeekly && c.weekdays && c.weekdays.length > 0) {
    if (date < c.date || (c.endDate && date > c.endDate)) return false;
    return c.weekdays.includes(weekday(date));
  }
  if (c.date === date) return true;
  if (!c.repeatWeekly || date < c.date) return false;
  if (c.endDate && date > c.endDate) return false;
  if (c.weekdays && c.weekdays.length > 0) return c.weekdays.includes(weekday(date));
  return daysBetween(c.date, date) % 7 === 0;
}

interface Segment {
  start: number;
  end: number;
  first: boolean;
  last: boolean;
  occurrence: DateStr;
}

/** Partes del compromiso que caen en `date` (los turnos nocturnos se parten en dos días). */
export function segmentsOn(c: Commitment, date: DateStr): Segment[] {
  const s = toMin(c.start);
  const e = toMin(c.end);
  const moves = c.moves ?? [];
  const occurs = (d: DateStr) => commitmentOccursOn(c, d) && !moves.some((m) => m.from === d);
  const segs: Segment[] = [];
  // Veces movidas a este día (cambios de un solo día).
  for (const m of moves) {
    if (m.to !== date || !commitmentOccursOn(c, m.from)) continue;
    const ms = toMin(m.start);
    let me = toMin(m.end);
    if (me <= ms) me = DAY_MIN;
    segs.push({ start: ms, end: me, first: true, last: true, occurrence: m.from });
  }
  if (e > s) {
    if (occurs(date)) segs.push({ start: s, end: e, first: true, last: true, occurrence: date });
    return segs;
  }
  // Cruza la medianoche.
  if (occurs(date)) segs.push({ start: s, end: DAY_MIN, first: true, last: e === 0, occurrence: date });
  const prev = addDays(date, -1);
  if (e > 0 && occurs(prev)) segs.push({ start: 0, end: e, first: false, last: true, occurrence: prev });
  return segs;
}

/** Paso 1: compromisos fijos con desplazamientos. Marca solapes y asigna acompañante si hace falta. */
export function placeCommitments(day: DayCtx, plan: PlanCtx, commitments: Commitment[]) {
  const careGroups: { blocks: ScheduledBlock[]; pref?: string; fixed?: boolean }[] = [];
  const fixed: ScheduledBlock[] = [];

  for (const c of commitments) {
    if (!plan.members.has(c.memberId)) continue;
    for (const seg of segmentsOn(c, day.date)) {
      const group: ScheduledBlock[] = [];
      const base = {
        date: day.date,
        memberId: c.memberId,
        needsCare: !!c.needsCare,
        sourceType: 'commitment' as const,
        sourceId: c.id,
        occurrence: seg.occurrence,
        icon: c.icon ?? defaultIcon(c.title, 'commitment'),
      };
      const id = `commitment:${c.id}:${seg.occurrence}:${day.date}:${seg.start}`;
      if (seg.first && c.travelBefore > 0) {
        group.push({ ...base, id: `${id}:before`, start: Math.max(0, seg.start - c.travelBefore), end: seg.start, title: `Ir a ${c.title}`, level: 'travel', icon: '🚶' });
      }
      group.push({ ...base, id, start: seg.start, end: seg.end, title: c.title, level: 'fixed' });
      if (seg.last && c.travelAfter > 0) {
        group.push({ ...base, id: `${id}:after`, start: seg.end, end: Math.min(DAY_MIN, seg.end + c.travelAfter), title: t('Vuelta de {title}', { title: c.title }), level: 'travel', icon: '🚶' });
      }
      for (const b of group) {
        day.blocks.push(b);
        fixed.push(b);
        occupy(day, plan, c.memberId, b.start, b.end, b.title, b.level === 'fixed' && interruptibleOn(c, day.date));
      }
      if (c.needsCare) careGroups.push({ blocks: group, pref: c.caregiverId, fixed: c.caregiverFixed });
    }
  }

  // Solapes entre fijos del mismo miembro.
  for (let i = 0; i < fixed.length; i++) {
    for (let j = i + 1; j < fixed.length; j++) {
      const a = fixed[i];
      const b = fixed[j];
      if (a.memberId === b.memberId && a.sourceId !== b.sourceId && overlaps(a, b)) {
        markConflict(a, t('Se solapa con «{title}»', { title: b.title }));
        markConflict(b, t('Se solapa con «{title}»', { title: a.title }));
      }
    }
  }

  // Compromisos que necesitan a alguien (p. ej. veterinario): desplazamiento incluido.
  careGroups.sort((a, b) => a.blocks[0].start - b.blocks[0].start);
  for (const { blocks: group, pref, fixed: mustBe } of careGroups) {
    const start = Math.min(...group.map((b) => b.start));
    const end = Math.max(...group.map((b) => b.end));
    const main = group.find((b) => b.level === 'fixed') ?? group[0];
    const res = assignCaregiver(day, plan, {
      memberId: main.memberId,
      start,
      end,
      preferredId: mustBe ? undefined : pref,
      forcedId: mustBe ? pref : undefined,
      label: `${memberName(plan, main.memberId)} · ${main.title}`,
    });
    for (const b of group) {
      if ('caregiverId' in res) b.caregiverId = res.caregiverId;
      else markConflict(b, res.conflict);
    }
  }
}

export function markConflict(b: ScheduledBlock, msg: string) {
  b.severity = 'conflict';
  b.warning = b.warning ? `${b.warning}. ${msg}` : msg;
}

export function markWarning(b: ScheduledBlock, msg: string) {
  if (b.severity !== 'conflict') b.severity = 'warning';
  b.warning = b.warning ? `${b.warning}. ${msg}` : msg;
}

/** Trabajo en casa ese día: interrumpible y (si se eligieron días) uno de ellos. */
export function interruptibleOn(c: Commitment, date: DateStr): boolean {
  if (!c.interruptible) return false;
  return !c.interruptibleDays?.length || c.interruptibleDays.includes(weekday(date));
}
