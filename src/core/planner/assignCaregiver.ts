import type { Id, ScheduledBlock } from '../model';
import { t } from '../../i18n';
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
  /** La persona forzada lo hace aunque esté ocupada (lo ha decidido alguien a mano). */
  insist?: boolean;
}

export type CareResult = { caregiverId: Id; pauseIn?: string; despite?: string } | { conflict: string };

/** Pausa máxima que se mete dentro de un trabajo interrumpible. */
export const MAX_PAUSE_MIN = 30;

export function isFree(day: DayCtx, id: Id, start: number, end: number, allowSoft = false): boolean {
  const busy = busyOf(day, id);
  return !firstOverlap(allowSoft ? busy.filter((b) => !b.soft) : busy, { start, end });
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
  const verb = plan.members.get(memberId)?.kind === 'pet' ? t('estar con') : 'ir con';
  const free = (id: Id) => candidates.some((c) => c.id === id) && isFree(day, id, start, end);

  let chosen: Id | undefined;
  if (req.forcedId) {
    if (isAway(plan.members.get(req.forcedId), day.date)) {
      return { conflict: t('{v0} está fuera ese día', { v0: memberName(plan, req.forcedId) }) };
    }
    if (!free(req.forcedId)) {
      const canPause = end - start <= MAX_PAUSE_MIN && isFree(day, req.forcedId, start, end, true);
      if (!canPause && req.insist) {
        const clash = firstOverlap(busyOf(day, req.forcedId), { start, end });
        occupy(day, plan, req.forcedId, start, end, req.label);
        return { caregiverId: req.forcedId, despite: clash?.label ?? t('otra cosa') };
      }
      if (!canPause) return { conflict: t('{v0} no está libre para {verb} {v2}', { v0: memberName(plan, req.forcedId), verb, v2: memberName(plan, memberId) }) };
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
  // Nadie libre del todo: si es un rato corto, una pausa en un trabajo interrumpible (trabajo en casa).
  let pauseIn: string | undefined;
  if (!chosen && end - start <= MAX_PAUSE_MIN) {
    const forced = req.forcedId ? [req.forcedId] : [];
    const pool = forced.length ? candidates.filter((c) => forced.includes(c.id)) : candidates;
    const soft = pool.filter((c) => isFree(day, c.id, start, end, true));
    soft.sort((a, b) => (a.id === req.preferredId ? -1 : b.id === req.preferredId ? 1 : 0) || (day.load.get(a.id) ?? 0) - (day.load.get(b.id) ?? 0) || a.order - b.order);
    chosen = soft[0]?.id;
  }
  if (chosen) pauseIn = busyOf(day, chosen).find((b) => b.soft && b.start < end && start < b.end)?.label;
  if (!chosen) return { conflict: t('Nadie está libre para {verb} {v1}', { verb, v1: memberName(plan, memberId) }) };

  occupy(day, plan, chosen, start, end, req.label);
  return pauseIn ? { caregiverId: chosen, pauseIn } : { caregiverId: chosen };
}

function previousCareBlock(blocks: ScheduledBlock[], memberId: Id, start: number): ScheduledBlock | undefined {
  let best: ScheduledBlock | undefined;
  for (const b of blocks) {
    if (b.memberId !== memberId || !b.caregiverId) continue;
    if (b.end <= start && start - b.end <= CONTINUITY_GAP_MIN && (!best || b.end > best.end)) best = b;
  }
  return best;
}
