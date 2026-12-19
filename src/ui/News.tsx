import type { HouseData } from '../core/model';
import { t } from '../i18n';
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
export function newsFor(data: HouseData, meId: string, dismissed: Set<string>, since = new Date(Date.now() - 30 * 864e5).toISOString()): NewsItem[] {
  const out: NewsItem[] = [];
  const items = [
    ...data.commitments.map((x) => ({ type: 'commitment' as const, x, mine: x.memberId === meId || x.caregiverId === meId })),
    ...data.routines.map((x) => ({ type: 'routine' as const, x, mine: x.memberId === meId || x.preferredCaregiverId === meId })),
    ...data.tasks.map((x) => ({ type: 'task' as const, x, mine: x.memberId === meId || x.assigneeId === meId })),
  ];
  const name = (id?: string) => data.members.find((m) => m.id === id)?.name ?? t('Alguien');
  for (const { type, x, mine } of items) {
    if (!x.updatedAt || x.updatedAt <= since || !x.updatedBy || x.updatedBy === meId) continue;
    const created = x.createdBy === x.updatedBy;
    if (x.createdBy === meId) {
      out.push({ id: `u-${x.id}-${x.updatedAt}`, at: x.updatedAt, who: x.updatedBy, text: t('{v0} ha cambiado «{title}», que creaste tú', { v0: name(x.updatedBy), title: x.title }), target: { type, id: x.id } });
    } else if (mine && created) {
      out.push({ id: `a-${x.id}-${x.updatedAt}`, at: x.updatedAt, who: x.updatedBy, text: t('{v0} te ha apuntado «{title}»', { v0: name(x.updatedBy), title: x.title }), target: { type, id: x.id } });
    }
  }
  for (const n of data.notes) {
    if (n.createdAt <= since || !n.authorId || n.authorId === meId) continue;
    const it = items.find((i) => i.type === n.targetType && i.x.id === n.targetId);
    if (!it || !(it.x.createdBy === meId || it.mine)) continue;
    out.push({ id: `n-${n.id}`, at: n.createdAt, who: n.authorId, text: t('{v0} escribió en «{title}»: {text}', { v0: name(n.authorId), title: it.x.title, text: n.text }), target: { type: n.targetType, id: n.targetId } });
  }
  return out.filter((n) => !dismissed.has(n.id)).sort((a, b) => b.at.localeCompare(a.at));
}

export function NewsSheet({ open, onClose, data, news, onDismiss }: { open: boolean; onClose: () => void; data: HouseData; news: NewsItem[]; onDismiss: (ids: string[]) => void }) {
  const { byId } = useMembers(data);
  return (
    <Sheet open={open} onClose={onClose} title={t('Novedades')}>
      {news.length === 0 ? (
        <p className="muted">{t('No hay avisos pendientes. Aquí verás cuando alguien cambie algo que creaste, te deje una nota o te encargue algo. Se quedan hasta que pulses «Entendido».')}</p>
      ) : (
        <>
          <NewsList news={news} data={data} onDismiss={onDismiss} byId={byId} />
          {news.length > 1 && <button className="btn btn-ghost w-full mt-3" onClick={() => onDismiss(news.map((n) => n.id))}>{t('Entendido, todos')}</button>}
        </>
      )}
    </Sheet>
  );
}

export function NewsList({ news, onDismiss, byId }: { news: NewsItem[]; data: HouseData; onDismiss: (ids: string[]) => void; byId: Map<string, import('../core/model').Member> }) {
  return (
    <ul className="flex flex-col gap-2">
      {news.map((n) => (
        <li key={n.id} className="card p-3 flex gap-3 items-start">
          <Avatar member={n.who ? byId.get(n.who) : undefined} size={32} />
          <div className="min-w-0 flex-1">
            <p className="text-sm">{n.text}</p>
            <p className="text-xs muted mt-0.5">{new Date(n.at).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
          </div>
          <button className="btn btn-soft !min-h-8 !px-2.5 text-xs shrink-0" onClick={() => onDismiss([n.id])}>{t('Entendido')}</button>
        </li>
      ))}
    </ul>
  );
}
