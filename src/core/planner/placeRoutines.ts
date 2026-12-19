import { isAway, type DateStr, type Routine, type RoutineException, type ScheduledBlock } from '../model';
import { t } from '../../i18n';
import { DAY_MIN, toMin, weekday } from '../time';
import { firstOverlap } from '../intervals';
import { defaultIcon } from '../library';
import { assignCaregiver } from './assignCaregiver';
import { busyOf, memberName, occupy, type DayCtx, type PlanCtx } from './context';
import { markConflict, markWarning } from './expandCommitments';

export function routineActiveOn(r: Routine, date: DateStr): boolean {
  if (r.validFrom && date < r.validFrom) return false;
  if (r.validTo && date > r.validTo) return false;
  return r.weekdays.length === 0 || r.weekdays.includes(weekday(date));
}

/** Paso 2: rutinas del día. Primero las de miembros prioritarios; dentro de cada grupo, por hora. */
export function placeRoutines(day: DayCtx, plan: PlanCtx, routines: Routine[], exceptions: RoutineException[]) {
  const movedAway = (ex?: RoutineException) => ex?.action === 'move' && !!ex.newDate && ex.newDate !== ex.date;
  const base = routines
    .filter((r) => plan.members.has(r.memberId) && routineActiveOn(r, day.date) && !isAway(plan.members.get(r.memberId), day.date))
    .map((r) => {
      const ex = exceptions.find((e) => e.routineId === r.id && e.date === day.date);
      if (ex?.action === 'skip' || movedAway(ex)) return null;
      const startT = ex?.action === 'move' && ex.newStart ? ex.newStart : r.start;
      const endT = ex?.action === 'move' && ex.newEnd ? ex.newEnd : r.end;
      const start = toMin(startT);
      let end = toMin(endT);
      if (end <= start) end = DAY_MIN;
      return { r, start, end, occurrence: day.date, forcedId: ex?.caregiverId ?? (r.caregiverFixed ? r.preferredCaregiverId : undefined), insist: !!ex?.caregiverId };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  // Veces de otros días movidas a hoy.
  const movedIn = exceptions
    .filter((ex) => movedAway(ex) && ex.newDate === day.date)
    .flatMap((ex) => {
      const r = routines.find((x) => x.id === ex.routineId);
      if (!r || !plan.members.has(r.memberId) || !routineActiveOn(r, ex.date) || isAway(plan.members.get(r.memberId), day.date)) return [];
      const start = toMin(ex.newStart ?? r.start);
      let end = toMin(ex.newEnd ?? r.end);
      if (end <= start) end = DAY_MIN;
      return [{ r, start, end, occurrence: ex.date, forcedId: ex.caregiverId ?? (r.caregiverFixed ? r.preferredCaregiverId : undefined), insist: !!ex.caregiverId }];
    });
  const todays = [...base, ...movedIn];

  const prio = (id: string) => (plan.members.get(id)?.isPriority ? 0 : 1);
  todays.sort((a, b) => prio(a.r.memberId) - prio(b.r.memberId) || a.start - b.start || a.end - b.end);

  for (const { r, start, end, forcedId, insist, occurrence } of todays) {
    const member = plan.members.get(r.memberId)!;
    const block: ScheduledBlock = {
      id: `routine:${r.id}:${occurrence}:${day.date}`,
      date: day.date,
      start,
      end,
      title: r.title,
      icon: r.icon ?? defaultIcon(r.title, 'routine'),
      level: member.isPriority ? 'priorityRoutine' : 'routine',
      memberId: r.memberId,
      needsCare: r.needsCare,
      sourceType: 'routine',
      sourceId: r.id,
      occurrence,
    };
    const clash = firstOverlap(busyOf(day, r.memberId), block);
    if (clash) markWarning(block, t('Choca con «{v0}»', { v0: clash.label ?? 'otra cosa' }));
    occupy(day, plan, r.memberId, start, end, r.title);

    // Si la rutina coincide con una cita de ese miembro que ya tiene acompañante
    // (p. ej. el paseo durante el veterinario), lo cubre esa misma persona.
    const during = r.needsCare
      ? day.blocks.find((x) => x.memberId === r.memberId && x.sourceType === 'commitment' && x.caregiverId && x.start < end && start < x.end)
      : undefined;
    if (during) {
      block.caregiverId = during.caregiverId;
      block.severity = 'warning';
      block.warning = t('Coincide con «{title}»', { title: during.title });
    } else if (r.needsCare) {
      const res = assignCaregiver(day, plan, {
        memberId: r.memberId,
        start,
        end,
        preferredId: r.preferredCaregiverId,
        forcedId,
        insist,
        label: `${memberName(plan, r.memberId)} · ${r.title}`,
      });
      if ('caregiverId' in res) {
        block.caregiverId = res.caregiverId;
        if (res.pauseIn) markWarning(block, t('Pausa en «{pauseIn}»', { pauseIn: res.pauseIn }));
        if (res.despite) markWarning(block, t('{v0} lo hace aunque coincide con «{despite}»', { v0: memberName(plan, res.caregiverId), despite: res.despite }));
      } else markConflict(block, res.conflict);
    }
    day.blocks.push(block);
  }
}
