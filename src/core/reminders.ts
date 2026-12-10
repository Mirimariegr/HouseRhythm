import type { DayPlan, HouseData } from './model';
import { addDays, fmt, localToUtc } from './time';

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

/**
 * Avisos de las próximas `hours` horas: unos minutos antes de cada bloque de quien lo hace
 * (si tiene cuenta) y el del domingo para organizar la semana. Puro: no toca nada.
 */
export function remindersFor(data: Pick<HouseData, 'household' | 'members'>, days: DayPlan[], now: Date, hours = 24 * 8): Reminder[] {
  const tz = data.household.timezone;
  const until = now.getTime() + hours * 3600_000;
  const people = new Map(data.members.filter((m) => m.kind === 'person' && m.userId && !m.inactive).map((m) => [m.id, m]));
  const name = (id?: string) => data.members.find((m) => m.id === id)?.name;
  const out: Reminder[] = [];
  const seen = new Set<string>();
  const push = (r: Reminder) => { if (!seen.has(r.key)) { seen.add(r.key); out.push(r); } };

  for (const day of days) {
    const leaves = new Set(day.blocks.filter((b) => b.level === 'travel' && b.title.startsWith('Ir a')).map((b) => `${b.sourceId}:${b.occurrence ?? b.date}`));
    const sorted = [...day.blocks].sort((a, b) => a.start - b.start);
    for (const b of sorted) {
      if (b.done) continue;
      if (b.level === 'travel' && !b.title.startsWith('Ir a')) continue;
      if (b.level !== 'travel' && leaves.has(`${b.sourceId}:${b.occurrence ?? b.date}`)) continue; // ya avisa «Ir a…»
      if (REVIEW_RE.test(b.title)) continue; // tiene su propio aviso
      const doerId = b.caregiverId ?? b.memberId;
      const doer = people.get(doerId);
      if (!doer) continue;
      // Al terminar: «¿Cómo ha ido?» (si lo ha pedido), salvo trayectos y si sigue otro trozo de lo mismo.
      if (doer.askAfter && b.level !== 'travel' && !sorted.some((x) => x !== b && x.sourceId === b.sourceId && (x.caregiverId ?? x.memberId) === doerId && x.start >= b.end && x.start - b.end <= 15)) {
        const endAt = localToUtc(day.date, b.end, tz).getTime();
        if (endAt > now.getTime() && endAt <= until) {
          push({ key: `${doerId}:after:${b.id}`, memberId: doerId, fireAt: new Date(endAt).toISOString(), title: `¿Cómo ha ido? ${b.icon ?? ''} ${b.title}`.replace(/\s+/g, ' ').trim(), body: 'Toca para apuntar si lo has hecho.', url: './' });
        }
      }
      const before = doer.reminderMin ?? DEFAULT_REMINDER_MIN;
      if (before <= 0) continue;
      // Un trozo que sigue a otro de lo mismo no vuelve a avisar.
      if (sorted.some((x) => x !== b && x.sourceId === b.sourceId && (x.caregiverId ?? x.memberId) === doerId && x.end <= b.start && b.start - x.end <= 15)) continue;
      const at = localToUtc(day.date, b.start, tz).getTime() - before * 60_000;
      if (at <= now.getTime() || at > until) continue;
      const care = b.caregiverId && b.caregiverId !== b.memberId ? ` · con ${name(b.memberId)}` : '';
      push({
        key: `${doerId}:${b.id}`, memberId: doerId, fireAt: new Date(at).toISOString(),
        title: `${b.icon ?? '⏰'} ${b.title}`,
        body: b.level === 'travel' ? `Sal en ${before} min · llegas a las ${fmt(b.end)}${care}` : `En ${before} min · ${fmt(b.start)}–${fmt(b.end)}${care}`,
      });
    }
    // Domingo (o el día del plan de revisión): organizar la semana que viene.
    const review = day.blocks.find((x) => REVIEW_RE.test(x.title));
    const isSunday = new Date(`${day.date}T12:00:00Z`).getUTCDay() === 0;
    if (review || isSunday) {
      const start = review?.start ?? REVIEW_DEFAULT_MIN;
      const at = localToUtc(day.date, start, tz).getTime();
      if (at > now.getTime() && at <= until) {
        for (const p of people.values()) {
          if (!p.canCare || p.weeklyReminder === false) continue;
          push({
            key: `${p.id}:review:${day.date}`, memberId: p.id, fireAt: new Date(at).toISOString(),
            title: '🗓️ Toca organizar la semana que viene',
            body: `Del ${addDays(day.date, 1).slice(8)} en adelante: el organizador mira conflictos, ausencias y tareas sin asignar.`,
            url: './?organizar=1',
          });
        }
      }
    }
  }
  return out.sort((a, b) => a.fireAt.localeCompare(b.fireAt));
}
