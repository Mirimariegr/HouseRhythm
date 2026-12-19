import type { DayPlan, HouseData, Member } from './model';
import { fmt, isValidTime, localToUtc, startOfWeek, toMin, weekday } from './time';
import { dueState, ownerOf, pointsToday, weekSummary } from './chores';
import { t } from '../i18n';

/** Aviso que el servidor enviará al móvil de una persona. */
export interface Reminder {
  key: string;
  memberId: string;
  fireAt: string;
  title: string;
  body: string;
  url?: string;
}

export const DEFAULT_REMINDER_MIN = 5;
/** Mismo patrón que el plan «Organizar / Revisar la semana». */
const REVIEW_RE = /(organiza|revisa|planifica|prepara).*semana/i;
const REVIEW_DEFAULT_MIN = 17 * 60;
const CHORES_DEFAULT = '09:00';

/** Día y hora en que esta persona organiza la semana (por defecto, domingo a las 17:00). */
export function planSlot(m?: Pick<Member, 'planDay' | 'planTime'>): { day: number; min: number } {
  return { day: m?.planDay ?? 0, min: m?.planTime && isValidTime(m.planTime) ? toMin(m.planTime) : REVIEW_DEFAULT_MIN };
}

/**
 * Avisos de las próximas `hours` horas: unos minutos antes de cada bloque de quien lo hace
 * (si tiene cuenta) y el del domingo para organizar la semana. Puro: no toca nada.
 */
export function remindersFor(data: Pick<HouseData, 'household' | 'members'> & Partial<Pick<HouseData, 'chores'>>, days: DayPlan[], now: Date, hours = 24 * 8): Reminder[] {
  const tz = data.household.timezone;
  const until = now.getTime() + hours * 3600_000;
  const people = new Map(data.members.filter((m) => m.kind === 'person' && m.userId && !m.inactive).map((m) => [m.id, m]));
  const name = (id?: string) => data.members.find((m) => m.id === id)?.name;
  const out: Reminder[] = [];
  const seen = new Set<string>();
  const push = (r: Reminder) => { if (!seen.has(r.key)) { seen.add(r.key); out.push(r); } };

  for (const day of days) {
    const leaves = new Set(day.blocks.filter((b) => b.level === 'travel' && b.id.endsWith(':before')).map((b) => `${b.sourceId}:${b.occurrence ?? b.date}`));
    const sorted = [...day.blocks].sort((a, b) => a.start - b.start);
    for (const b of sorted) {
      if (b.done) continue;
      if (b.level === 'travel' && !b.id.endsWith(':before')) continue;
      if (b.level !== 'travel' && leaves.has(`${b.sourceId}:${b.occurrence ?? b.date}`)) continue; // ya avisa «Ir a…»
      if (REVIEW_RE.test(b.title)) continue; // tiene su propio aviso
      const doerId = b.caregiverId ?? b.memberId;
      const doer = people.get(doerId);
      if (!doer) continue;
      // Al terminar: «¿Cómo ha ido?» (si lo ha pedido), salvo trayectos y si sigue otro trozo de lo mismo.
      if (doer.askAfter && b.level !== 'travel' && !sorted.some((x) => x !== b && x.sourceId === b.sourceId && (x.caregiverId ?? x.memberId) === doerId && x.start >= b.end && x.start - b.end <= 15)) {
        const endAt = localToUtc(day.date, b.end, tz).getTime();
        if (endAt > now.getTime() && endAt <= until) {
          push({ key: `${doerId}:after:${b.id}`, memberId: doerId, fireAt: new Date(endAt).toISOString(), title: `${t('¿Cómo ha ido?')} ${b.icon ?? ''} ${b.title}`.replace(/\s+/g, ' ').trim(), body: t('Toca para apuntar si lo has hecho.'), url: './' });
        }
      }
      const before = doer.reminderMin ?? DEFAULT_REMINDER_MIN;
      if (before <= 0) continue;
      // Un trozo que sigue a otro de lo mismo no vuelve a avisar.
      if (sorted.some((x) => x !== b && x.sourceId === b.sourceId && (x.caregiverId ?? x.memberId) === doerId && x.end <= b.start && b.start - x.end <= 15)) continue;
      const at = localToUtc(day.date, b.start, tz).getTime() - before * 60_000;
      if (at <= now.getTime() || at > until) continue;
      const care = b.caregiverId && b.caregiverId !== b.memberId ? ` · ${t('con {name}', { name: name(b.memberId) ?? '' })}` : '';
      push({
        key: `${doerId}:${b.id}`, memberId: doerId, fireAt: new Date(at).toISOString(),
        title: `${b.icon ?? '⏰'} ${b.title}`,
        body: b.level === 'travel' ? `${t('Sal en {n} min · llegas a las {time}', { n: before, time: fmt(b.end) })}${care}` : `${t('En {n} min', { n: before })} · ${fmt(b.start)}–${fmt(b.end)}${care}`,
      });
    }
    // Organizar la semana: el plan de revisión si lo hay; si no, el día y la hora que elija cada persona.
    const review = day.blocks.find((x) => REVIEW_RE.test(x.title));
    for (const p of people.values()) {
      if (!p.canCare || p.weeklyReminder === false) continue;
      const slot = planSlot(p);
      if (!review && weekday(day.date) !== slot.day) continue;
      const at = localToUtc(day.date, review?.start ?? slot.min, tz).getTime();
      if (at <= now.getTime() || at > until) continue;
      const sum = weekSummary(data.chores ?? [], startOfWeek(day.date, data.household.weekStartsOn ?? 1));
      push({
        key: `${p.id}:review:${day.date}`, memberId: p.id, fireAt: new Date(at).toISOString(),
        title: t('🗓️ Toca organizar la semana'),
        body: (sum.total ? t('Esta semana la casa ha hecho {n} tareas 🎉. ', { n: sum.total }) : '') + t('Son 5 minutos: reparto de casa y un vistazo a la agenda.'),
        url: './?organizar=1',
      });
    }
    // Tareas de casa: un aviso por la mañana con lo que toca ese día.
    for (const p of people.values()) {
      const at0 = p.choresAt ?? CHORES_DEFAULT;
      if (!at0 || !isValidTime(at0)) continue;
      const list = (data.chores ?? []).filter((c) => {
        if (c.archived) return false;
        const st = dueState(c, day.date).state;
        if (st !== 'late' && st !== 'today') return false;
        const o = ownerOf(c, day.date, data.household.weekStartsOn ?? 1);
        return o ? o === p.id : p.canCare;
      });
      if (!list.length) continue;
      const at = localToUtc(day.date, toMin(at0), tz).getTime();
      if (at <= now.getTime() || at > until) continue;
      const stars = list.reduce((s0, c) => s0 + pointsToday(c, day.date).points, 0);
      push({
        key: `${p.id}:casa:${day.date}`, memberId: p.id, fireAt: new Date(at).toISOString(),
        title: t('🏠 Hoy en casa · {n} ⭐ en juego', { n: stars }),
        body: list.slice(0, 4).map((c) => `${c.icon ?? '✅'} ${c.title}`).join(' · ') + (list.length > 4 ? ` · +${list.length - 4}` : ''),
        url: './?casa=1',
      });
    }
  }
  return out.sort((a, b) => a.fireAt.localeCompare(b.fireAt));
}
