import { useEffect, useRef } from 'react';
import { isAway, type DayPlan, type Member, type ScheduledBlock } from '../core/model';
import { fmt } from '../core/time';
import { Avatar } from './controls';

const PX = 1.15; // píxeles por minuto
const MIN_H = 20;

interface Placed {
  b: ScheduledBlock;
  caring: boolean;
  lane: number;
  lanes: number;
}

/** Reparte en carriles los bloques que se pisan dentro de una misma columna. */
function lay(blocks: { b: ScheduledBlock; caring: boolean }[]): Placed[] {
  const sorted = [...blocks].sort((x, y) => x.b.start - y.b.start || y.b.end - x.b.end);
  const out: Placed[] = [];
  let group: Placed[] = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => (g.lanes = lanes));
    out.push(...group);
    group = [];
  };
  for (const it of sorted) {
    const visualEnd = Math.max(it.b.end, it.b.start + MIN_H / PX);
    if (it.b.start >= groupEnd && group.length) flush();
    const laneEnds: number[] = [];
    group.forEach((g) => (laneEnds[g.lane] = Math.max(laneEnds[g.lane] ?? -1, Math.max(g.b.end, g.b.start + MIN_H / PX))));
    let lane = laneEnds.findIndex((e) => e <= it.b.start);
    if (lane < 0) lane = laneEnds.length;
    group.push({ ...it, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, visualEnd);
  }
  if (group.length) flush();
  return out;
}

/** Vista en columnas: una por miembro elegido, con la hora en vertical. */
export function Columns({ day, members, byId, nowMin, onOpen }: {
  day: DayPlan;
  members: Member[];
  byId: Map<string, Member>;
  nowMin?: number;
  onOpen: (b: ScheduledBlock) => void;
}) {
  const perCol = members.map((m) => ({
    m,
    items: day.blocks
      .filter((b) => b.memberId === m.id || (b.caregiverId === m.id && b.memberId !== m.id))
      .map((b) => ({ b, caring: b.memberId !== m.id })),
  }));
  const all = perCol.flatMap((c) => c.items.map((i) => i.b));
  const from = Math.min(6 * 60, ...all.map((b) => Math.floor(b.start / 60) * 60));
  const to = Math.max(22 * 60, ...all.map((b) => Math.ceil(b.end / 60) * 60));
  const height = (to - from) * PX;
  const hours: number[] = [];
  for (let h = from; h <= to; h += 60) hours.push(h);
  const y = (min: number) => (min - from) * PX;
  const scroller = useRef<HTMLDivElement>(null);
  const firstStart = all.length ? Math.min(...all.map((b) => b.start)) : from;
  const focus = nowMin !== undefined && nowMin >= from && nowMin <= to ? nowMin - 45 : firstStart - 15;

  // Al abrir, colocar la vista en «ahora» (hoy) o en el primer bloque del día.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = Math.max(0, y(focus));
  }, [day.date, members.length]);

  return (
    <div className="card overflow-hidden">
      <div ref={scroller} className="overflow-auto overscroll-contain" style={{ maxHeight: 'min(68dvh, 620px)' }}>
        <div style={{ minWidth: 40 + members.length * 98 }}>
          <div className="sticky top-0 z-10 flex border-b line" style={{ background: 'var(--card)' }}>
            <div className="w-10 shrink-0" />
            {members.map((m) => (
              <div key={m.id} className="flex-1 min-w-0 flex items-center gap-1.5 px-1.5 py-2 border-l line">
                <Avatar member={m} size={24} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold truncate leading-tight">{m.name}</span>
                  {isAway(m, day.date) && <span className="block text-[10px] font-bold warn leading-tight">{m.inactive ? 'Inactivo' : 'Fuera'}</span>}
                </span>
              </div>
            ))}
          </div>
          <div className="relative flex" style={{ height }}>
            <div className="w-10 shrink-0 relative">
              {hours.map((h) => (
                <span key={h} className="absolute right-1.5 mono text-[10px] muted -translate-y-1/2" style={{ top: y(h) }}>{fmt(h).slice(0, 2)}</span>
              ))}
            </div>
            {hours.map((h) => (
              <span key={h} className="absolute left-10 right-0 h-px" style={{ top: y(h), background: 'var(--line)' }} />
            ))}
            {perCol.map(({ m, items }) => (
              <div key={m.id} className="relative flex-1 min-w-0 border-l line">
                {lay(items).map(({ b, caring, lane, lanes }) => {
                  const owner = byId.get(b.memberId);
                  const color = (caring ? owner?.color : m.color) ?? '#888';
                  const h = Math.max(MIN_H, (b.end - b.start) * PX - 2);
                  const tiny = h < 36;
                  const conflict = b.severity === 'conflict';
                  return (
                    <button
                      key={b.id}
                      onClick={() => onOpen(b)}
                      className={`absolute rounded-lg px-1.5 text-left overflow-hidden flex flex-col justify-start ${caring ? 'care-stripes' : ''}`}
                      style={{
                        top: y(b.start) + 1,
                        height: h,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                        background: `color-mix(in srgb, ${color} ${caring ? 14 : 24}%, var(--card))`,
                        boxShadow: conflict ? 'inset 0 0 0 2px var(--conflict)' : b.suggested ? 'none' : `inset 0 0 0 1px color-mix(in srgb, ${color} 45%, transparent)`,
                        outline: b.suggested && !conflict ? `1.5px dashed color-mix(in srgb, ${color} 70%, transparent)` : undefined,
                        outlineOffset: -1.5,
                        opacity: b.level === 'travel' ? 0.7 : 1,
                      }}
                      title={`${fmt(b.start)}–${fmt(b.end)} ${b.title}`}
                    >
                      <span className={`block leading-tight ${tiny ? 'text-[11px] truncate pt-0.5' : 'text-xs pt-1'}`}>
                        <span className="mono muted">{fmt(b.start)}</span>{' '}
                        <span className={`font-semibold ${b.done ? 'line-through' : ''}`}>{b.icon} {b.title}</span>
                      </span>
                      {!tiny && caring && owner && <span className="block text-[11px] muted truncate">con {owner.name}</span>}
                      {!tiny && !caring && b.caregiverId && <span className="block text-[11px] muted truncate">con {byId.get(b.caregiverId)?.name}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
            {nowMin !== undefined && nowMin >= from && nowMin <= to && (
              <span className="absolute left-10 right-0 h-0.5 z-[5] pointer-events-none" style={{ top: y(nowMin), background: 'var(--sun)' }} aria-label="ahora" />
            )}
          </div>
        </div>
      </div>
      <p className="text-xs muted px-3 py-2 border-t line">Una columna por persona. Rayado: a quién acompaña. Toca un bloque para ver los detalles.</p>
    </div>
  );
}
