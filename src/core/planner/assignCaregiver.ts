import type { Id, ScheduledBlock } from '../model';
import { firstOverlap } from '../intervals';
import { busyOf, carersOn, memberName, occupy, type DayCtx, type PlanCtx } from './context';
import { isAway } from '../model';

/** Huecos de hasta estos minutos entre dos bloques seguidos cuentan como «continuación». */
export const CONTINUITY_GAP_MIN = 10;

export interface CareRequest {
  memberId: Id;
  start: number;
  end: number;
  label: string;
  preferredId?: Id;
  /** Asignación obligada por una excepción («hoy lo hace Cristian»). */
  forcedId?: Id;
}

export type CareResult = { caregiverId: Id } | { conflict: string };

export function isFree(day: DayCtx, id: Id, start: number, end: number): boolean {
  return !firstOverlap(busyOf(day, id), { start, end });
}

/**
 * Elige quién acompaña:
 * 1. Asignación forzada (excepción) si está libre.
 * 2. Persona preferida si está libre.
 * 3. Quien ya acompañaba al miembro justo antes (menos relevos: TDAH-friendly).
 * 4. Quien menos carga tenga ese día (empate: orden de la casa).
 */
export function assignCaregiver(day: DayCtx, plan: PlanCtx, req: CareRequest): CareResult {
  const { memberId, start, end } = req;
  const candidates = carersOn(plan, day.date).filter((p) => p.id !== memberId);
  const verb = plan.members.get(memberId)?.kind === 'pet' ? 'estar con' : 'ir con';
  const free = (id: Id) => candidates.some((c) => c.id === id) && isFree(day, id, start, end);

  let chosen: Id | undefined;
  if (req.forcedId) {
    if (isAway(plan.members.get(req.forcedId), day.date)) {
      return { conflict: `${memberName(plan, req.forcedId)} está fuera ese día` };
    }
    if (!free(req.forcedId)) {
      return { conflict: `${memberName(plan, req.forcedId)} no está libre para ${verb} ${memberName(plan, memberId)}` };
    }
    chosen = req.forcedId;
  }
  if (!chosen && req.preferredId && free(req.preferredId)) chosen = req.preferredId;
  if (!chosen) {
    const prev = previousCareBlock(day.blocks, memberId, start);
    if (prev?.caregiverId && free(prev.caregiverId)) chosen = prev.caregiverId;
  }
  if (!chosen) {
    const freeOnes = candidates.filter((c) => isFree(day, c.id, start, end));
    freeOnes.sort((a, b) => (day.load.get(a.id) ?? 0) - (day.load.get(b.id) ?? 0) || a.order - b.order);
    chosen = freeOnes[0]?.id;
  }
  if (!chosen) return { conflict: `Nadie está libre para ${verb} ${memberName(plan, memberId)}` };

  occupy(day, plan, chosen, start, end, req.label);
  return { caregiverId: chosen };
}

function previousCareBlock(blocks: ScheduledBlock[], memberId: Id, start: number): ScheduledBlock | undefined {
  let best: ScheduledBlock | undefined;
  for (const b of blocks) {
    if (b.memberId !== memberId || !b.caregiverId) continue;
    if (b.end <= start && start - b.end <= CONTINUITY_GAP_MIN && (!best || b.end > best.end)) best = b;
  }
  return best;
}
