import type { HouseData } from '../core/model';
import { Avatar, Sheet } from './controls';
import { useMembers } from './ctx';

export interface NewsItem {
  id: string;
  at: string;
  who?: string;
  text: string;
  target: { type: 'commitment' | 'routine' | 'task'; id: string };
}

/**
 * Novedades para un miembro: cambios que otros hacen en lo que creaste,
 * notas nuevas en tus cosas y encargos nuevos para ti.
 */
export function newsFor(data: HouseData, meId: string, since: string): NewsItem[] {
  const out: NewsItem[] = [];
  const items = [
    ...data.commitments.map((x) => ({ type: 'commitment' as const, x, mine: x.memberId === meId || x.caregiverId === meId })),
    ...data.routines.map((x) => ({ type: 'routine' as const, x, mine: x.memberId === meId || x.preferredCaregiverId === meId })),
    ...data.tasks.map((x) => ({ type: 'task' as const, x, mine: x.memberId === meId || x.assigneeId === meId })),
  ];
  const name = (id?: string) => data.members.find((m) => m.id === id)?.name ?? 'Alguien';
  for (const { type, x, mine } of items) {
    if (!x.updatedAt || x.updatedAt <= since || !x.updatedBy || x.updatedBy === meId) continue;
    const created = x.createdBy === x.updatedBy;
    if (x.createdBy === meId) {
      out.push({ id: `u-${x.id}`, at: x.updatedAt, who: x.updatedBy, text: `${name(x.updatedBy)} ha cambiado «${x.title}», que creaste tú`, target: { type, id: x.id } });
    } else if (mine && created) {
      out.push({ id: `a-${x.id}`, at: x.updatedAt, who: x.updatedBy, text: `${name(x.updatedBy)} te ha apuntado «${x.title}»`, target: { type, id: x.id } });
    }
  }
  for (const n of data.notes) {
    if (n.createdAt <= since || !n.authorId || n.authorId === meId) continue;
    const it = items.find((i) => i.type === n.targetType && i.x.id === n.targetId);
    if (!it || !(it.x.createdBy === meId || it.mine)) continue;
    out.push({ id: `n-${n.id}`, at: n.createdAt, who: n.authorId, text: `${name(n.authorId)} escribió en «${it.x.title}»: ${n.text}`, target: { type: n.targetType, id: n.targetId } });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export function NewsSheet({ open, onClose, data, news }: { open: boolean; onClose: () => void; data: HouseData; news: NewsItem[] }) {
  const { byId } = useMembers(data);
  return (
    <Sheet open={open} onClose={onClose} title="Novedades">
      {news.length === 0 ? (
        <p className="muted">No hay nada nuevo. Aquí verás cuando alguien cambie algo que creaste, te deje una nota o te encargue algo.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {news.map((n) => (
            <li key={n.id} className="card p-3 flex gap-3">
              <Avatar member={n.who ? byId.get(n.who) : undefined} size={32} />
              <div className="min-w-0">
                <p className="text-sm">{n.text}</p>
                <p className="text-xs muted mt-0.5">{new Date(n.at).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
