import type { Member, ScheduledBlock } from '../core/model';
import { fmt } from '../core/time';
import { S } from '../i18n';
import { Avatar } from './controls';
import type { Badges } from './blockInfo';

interface Props {
  block: ScheduledBlock;
  byId: Map<string, Member>;
  /** Miembro desde cuyo punto de vista se mira (vista individual). */
  viewerId?: string;
  past?: boolean;
  badges?: Badges;
  onOpen: () => void;
  onToggleDone?: () => void;
}

export function BlockRow({ block: b, byId, viewerId, past, badges, onOpen, onToggleDone }: Props) {
  const member = byId.get(b.memberId);
  const carer = b.caregiverId ? byId.get(b.caregiverId) : undefined;
  const iCare = viewerId && b.caregiverId === viewerId && b.memberId !== viewerId;
  const conflict = b.severity === 'conflict';
  const warning = b.severity === 'warning';
  const color = member?.color ?? '#999';

  return (
    <li
      className={`card flex items-stretch gap-3 p-3 ${conflict ? 'conflict-bg' : ''}`}
      style={{
        borderLeft: `6px solid ${color}`,
        opacity: past && !conflict ? 0.55 : 1,
        borderColor: conflict ? 'var(--conflict)' : undefined,
        borderLeftColor: color,
        background: iCare ? `color-mix(in srgb, ${color} 12%, var(--card))` : undefined,
      }}
    >
      <button className="flex-1 min-w-0 flex gap-3 text-left" onClick={onOpen}>
        <div className="w-12 shrink-0 text-sm tabular-nums leading-tight pt-0.5">
          <div className="font-bold">{fmt(b.start)}</div>
          <div className="muted">{fmt(b.end)}</div>
        </div>
        <div className="relative shrink-0">
          <Avatar member={member} size={34} />
          {carer && (
            <span className="absolute -bottom-1 -right-1 rounded-full" style={{ boxShadow: '0 0 0 2px var(--card)' }}>
              <Avatar member={carer} size={18} />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className={`font-semibold leading-snug ${b.done ? 'line-through muted' : ''}`}>
            {b.icon && <span className="mr-1">{b.icon}</span>}
            {b.title}
          </div>
          <div className="text-xs muted flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
            {iCare ? (
              <span className="font-semibold" style={{ color }}>
                {member?.kind === 'pet' ? `${member.avatar && !member.avatar.startsWith('data:') ? member.avatar : ''} ${member.name} · ${S.youCare}` : `Vas con ${member?.name}`}
              </span>
            ) : (
              <span>{member?.name}</span>
            )}
            {carer && !iCare && <span>· {S.withX(carer.name)}</span>}
            <span>· {S.levels[b.level]}</span>
          </div>
          {badges && (badges.notes > 0 || badges.check || badges.list) && (
            <div className="flex flex-wrap gap-1.5 mt-1 text-xs font-semibold">
              {badges.notes > 0 && (
                <span className="rounded-full px-2 py-0.5" style={{ background: badges.openNotes ? 'var(--warn-bg)' : 'var(--line)', color: badges.openNotes ? 'var(--warn)' : undefined }}>
                  📝 {badges.notes}{badges.openNotes ? ' sin resolver' : ''}
                </span>
              )}
              {badges.check && <span className="rounded-full px-2 py-0.5" style={{ background: 'var(--line)' }}>☑️ {badges.check[0]}/{badges.check[1]}</span>}
              {badges.list && <span className="rounded-full px-2 py-0.5" style={{ background: 'var(--line)' }}>{badges.list.icon ?? '🛒'} {badges.list.pending} por comprar</span>}
            </div>
          )}
          {b.warning && (
            <div className={`text-xs font-semibold mt-1 ${conflict ? 'conflict' : warning ? 'warn' : ''}`}>⚠️ {b.warning}</div>
          )}
        </div>
      </button>
      {onToggleDone && (
        <button
          onClick={onToggleDone}
          aria-label={b.done ? 'Marcar como pendiente' : 'Marcar como hecha'}
          className="shrink-0 w-10 h-10 self-center rounded-full border-2 flex items-center justify-center text-lg"
          style={{ borderColor: b.done ? '#059669' : 'var(--line)', background: b.done ? '#059669' : 'transparent', color: 'white' }}
        >
          {b.done ? '✓' : ''}
        </button>
      )}
    </li>
  );
}
