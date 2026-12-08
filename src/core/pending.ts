import type { HouseData, Member, Task } from './model';

/** Adulto invitado que todavía no ha entrado en la app con su cuenta. */
export function awaitingAccount(m?: Member): boolean {
  return !!m && m.kind === 'person' && !!m.canCare && !m.userId && !m.inactive;
}

/** Quién hace la tarea: el responsable o, si es de una persona adulta, ella misma. */
export function doerOf(t: Task, members: Member[]): Member | undefined {
  if (t.assigneeId) return members.find((m) => m.id === t.assigneeId);
  const owner = members.find((m) => m.id === t.memberId);
  return owner && owner.kind === 'person' && owner.canCare ? owner : undefined;
}

/**
 * Marca la tarea como «pendiente de confirmar» si se le da a alguien que aún no tiene cuenta
 * (y no la crea esa misma persona). Se quita sola si cambia el responsable.
 * Cuando la persona entra y dice «me va bien», se guarda sin pendingFor.
 */
export function applyPendingFor(t: Task, data: Pick<HouseData, 'members'>, meId: string | null): Task {
  const doer = doerOf(t, data.members);
  if (doer && awaitingAccount(doer) && doer.id !== meId && !t.done) return t.pendingFor === doer.id ? t : { ...t, pendingFor: doer.id };
  if (t.pendingFor && t.pendingFor !== doer?.id) {
    const { pendingFor: _, ...rest } = t;
    return rest;
  }
  return t;
}

/** «No puedo»: la tarea vuelve a «sin asignar» para que otra persona la coja. */
export function declineTask(t: Task, meId: string): Task {
  const { pendingFor: _, ...rest } = t;
  return { ...rest, assigneeId: undefined, memberId: rest.memberId === meId ? undefined : rest.memberId, autoAssign: false, accepted: false };
}

export function confirmTask(t: Task): Task {
  const { pendingFor: _, ...rest } = t;
  return rest;
}
