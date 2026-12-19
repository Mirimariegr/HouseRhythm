import type { ActivityLog, Member, ScheduledBlock } from '../core/model';
import { logLabel } from './logs';
import { fmt } from '../core/time';
import { S, t } from '../i18n';
import { Avatar } from './controls';
import type { Badges } from './blockInfo';
import { Icon } from './icons';

interface Props {
  block: ScheduledBlock;
  byId: Map<string, Member>;
  /** Miembro desde cuyo punto de vista se mira (vista individual). */
  viewerId?: string;
  past?: boolean;
  /** Está pasando ahora mismo. */
  live?: boolean;
  badges?: Badges;
  /** Sin la línea de tiempo (tarjetas sueltas). */
  plain?: boolean;
  onOpen: () => void;
  onToggleDone?: () => void;
  /** Aceptar la hora sugerida (tareas). */
  onAccept?: () => void;
  /** Cómo fue (si ya se registró). */
  log?: ActivityLog;
}

/** Una fila de la agenda: hora en mono, punto del miembro en la línea de tiempo y la tarjeta. */
export function BlockRow({ block: b, byId, viewerId, past, live, badges, plain, onOpen, onToggleDone, onAccept, log }: Props) {
  const member = byId.get(b.memberId);
  const carer = b.caregiverId ? byId.get(b.caregiverId) : undefined;
  const iCare = !!viewerId && b.caregiverId === viewerId && b.memberId !== viewerId;
  const conflict = b.severity === 'conflict';
  const color = member?.color ?? '#888';
  const careLabel = member?.kind === 'pet' ? t('Te toca con {name}', { name: member.name }) : t('Vas con {name}', { name: member?.name });

  const card = (
    <div
      className="card flex-1 min-w-0 flex items-stretch"
      style={{
        background: conflict ? 'var(--conflict-bg)' : iCare ? `color-mix(in srgb, ${color} 11%, var(--card))` : undefined,
        boxShadow: conflict ? 'inset 0 0 0 1.5px var(--conflict)' : live ? 'inset 0 0 0 2px var(--sun), var(--shadow)' : b.suggested ? 'none' : undefined,
        outline: b.suggested && !conflict ? '1.5px dashed color-mix(in srgb, var(--brand) 55%, transparent)' : undefined,
        outlineOffset: -1.5,
        opacity: past && !conflict ? 0.5 : 1,
      }}
    >
      <button className="flex-1 min-w-0 flex gap-3 text-left p-3" onClick={onOpen}>
        <div className="relative shrink-0 pt-0.5">
          <Avatar member={member} size={34} />
          {carer && (
            <span className="absolute -bottom-1 -right-1.5 rounded-full" style={{ boxShadow: '0 0 0 2px var(--card)' }}>
              <Avatar member={carer} size={18} />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {log && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-0.5 mb-1 mr-1"
              style={{ background: log.status === 'skipped' ? 'var(--conflict-bg)' : 'var(--brand-soft)', color: log.status === 'skipped' ? 'var(--conflict)' : 'var(--brand)' }}>
              {log.status === 'skipped' ? '✕' : '✓'} {logLabel(log)}
            </span>
          )}
          {b.suggested && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-0.5 mb-1 mr-1" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>{t('Sugerencia')}</span>
          )}
          {iCare && (
            <span className="inline-block text-[11px] font-bold rounded-full px-2 py-0.5 mb-1" style={{ background: color, color: '#fff' }}>{careLabel}</span>
          )}
          <div className={`font-semibold leading-snug ${b.done ? 'line-through muted' : ''}`}>
            {b.icon && <span className="mr-1.5">{b.icon}</span>}
            {b.title}
          </div>
          <div className="text-[13px] muted mt-0.5">
            {member?.name}
            {carer && !iCare && <> · {S.withX(carer.name)}</>}
            <> · {S.levels[b.level]}</>
            {plain && <> · <span className="mono">{fmt(b.start)}–{fmt(b.end)}</span></>}
          </div>
          {badges && (badges.notes > 0 || badges.check || badges.list || badges.pending) && (
            <div className="flex flex-wrap gap-1.5 mt-1.5 text-xs font-semibold">
              {badges.notes > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style={{ background: badges.openNotes ? 'var(--sun-soft)' : 'var(--bg-deep)', color: badges.openNotes ? 'var(--warn)' : 'var(--muted)' }}>
                  <Icon name="note" size={13} /> {badges.notes}{badges.openNotes ? t(' por leer') : ''}
                </span>
              )}
              {badges.check && (
                <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style={{ background: 'var(--bg-deep)', color: 'var(--muted)' }}>
                  <Icon name="check" size={13} /> {badges.check[0]}/{badges.check[1]}
                </span>
              )}
              {badges.list && (
                <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style={{ background: 'var(--bg-deep)', color: 'var(--muted)' }}>
                  <Icon name="cart" size={13} /> {badges.list.pending} por comprar
                </span>
              )}
              {badges.pending && (
                <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style={{ background: 'var(--sun-soft)', color: 'var(--warn)' }}>
                  <Icon name="clock" size={13} /> {badges.pending}
                </span>
              )}
            </div>
          )}
          {b.suggested && onAccept && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => { e.stopPropagation(); onAccept(); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onAccept(); } }}
              className="inline-flex items-center gap-1 mt-2 text-[13px] font-semibold rounded-full px-3 py-1"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              <Icon name="check" size={14} strokeWidth={2.4} /> {t('Aceptar esta hora')}
            </span>
          )}
          {b.warning && (
            <div className={`flex items-start gap-1 text-[13px] font-semibold mt-1.5 ${conflict ? 'conflict' : 'warn'}`}>
              <Icon name="alert" size={15} className="mt-0.5" /> <span>{b.warning}</span>
            </div>
          )}
        </div>
      </button>
      {onToggleDone && (
        <button
          onClick={onToggleDone}
          aria-label={b.done ? t('Marcar como pendiente') : t('Marcar como hecha')}
          className="shrink-0 w-9 h-9 m-3 ml-0 self-center rounded-full border-2 flex items-center justify-center"
          style={{ borderColor: b.done ? 'var(--brand)' : 'var(--line)', background: b.done ? 'var(--brand)' : 'transparent', color: 'var(--on-brand)' }}
        >
          {b.done && <Icon name="check" size={18} strokeWidth={2.4} />}
        </button>
      )}
    </div>
  );

  if (plain) return <li className="list-none">{card}</li>;

  return (
    <li className="relative flex gap-2.5 pb-2.5 list-none">
      <div className="w-[3.1rem] shrink-0 text-right pt-3 leading-tight">
        <div className="mono text-[15px] font-medium" style={{ color: live ? 'var(--ink)' : undefined }}>{fmt(b.start)}</div>
        <div className="mono text-xs muted">{fmt(b.end)}</div>
      </div>
      <div className="relative w-3 shrink-0 flex justify-center">
        <span className="absolute top-0 bottom-0 w-px" style={{ background: 'var(--line)' }} />
        <span className="relative mt-[1.05rem] w-3 h-3 rounded-full" style={{ background: conflict ? 'var(--conflict)' : color, boxShadow: `0 0 0 3px var(--bg)${live ? ', 0 0 0 6px var(--sun)' : ''}` }} />
      </div>
      {card}
    </li>
  );
}
