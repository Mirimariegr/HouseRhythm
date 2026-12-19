import { useMemo, useState } from 'react';
import { awayLabel, type HouseData, type Member, type ScheduledBlock, type WeekPlan } from '../core/model';
import { canMove } from '../core/moveBlock';
import { buildWeek } from '../core/planner/buildWeek';
import { addDays, startOfWeek, weekday } from '../core/time';
import { S, t } from '../i18n';
import { Icon } from './icons';
import { TimeGrid, type ExternalTask, type GridColumn } from './TimeGrid';

const visibleFor = (blocks: ScheduledBlock[], ids: Set<string> | null) =>
  ids ? blocks.filter((b) => ids.has(b.memberId) || (!!b.caregiverId && ids.has(b.caregiverId))) : blocks;

/** Semana: una columna por día. Arrastra bloques a otra hora o a otro día. */
export function WeekView({ plan, data, filter, byId, today, nowMin, onOpen, onDrop, onResize, onPickDay, onExternalDrop, tall, hidePets, onCreate }: {
  onCreate?: (date: string, start: number, memberId?: string) => void;
  onResize?: (b: ScheduledBlock, start: number, end: number) => void;
  /** Vista compacta: sin las rutinas de las mascotas (salvo si hay un problema). */
  hidePets?: boolean;
  onExternalDrop?: (t: ExternalTask, col: GridColumn, start: number) => void;
  tall?: boolean;
  plan: WeekPlan; data: HouseData; filter: string[]; byId: Map<string, Member>; today: string; nowMin: number;
  onOpen: (b: ScheduledBlock) => void; onDrop: (b: ScheduledBlock, date: string, start: number) => void; onPickDay: (date: string) => void;
}) {
  const ids = filter.length ? new Set(filter) : null;
  const viewer = filter.length === 1 ? filter[0] : undefined;
  const columns: GridColumn[] = plan.days.map((d) => ({
    key: d.date,
    date: d.date,
    header: (
      <button className="w-full text-center leading-tight" onClick={() => onPickDay(d.date)}>
        <span className="block text-[10px] font-bold muted">{S.weekdaysShort[weekday(d.date)]}</span>
        <span className="block text-sm font-bold" style={{ color: d.date === today ? 'var(--brand)' : undefined }}>{Number(d.date.slice(8))}{d.hasConflict ? ' •' : ''}</span>
        {(() => {
          const away = data.members.filter((m) => (!ids || ids.has(m.id)) && awayLabel(m, d.date) && !m.inactive);
          return away.length > 0 && !viewer ? <span className="block text-[10px] font-bold truncate" style={{ color: 'var(--warn)' }} title={away.map((m) => `${m.name}: ${awayLabel(m, d.date)}`).join('\n')}>✈️ {away.map((m) => m.name).join(', ')}</span> : null;
        })()}
      </button>
    ),
    blocked: viewer ? awayLabel(data.members.find((m) => m.id === viewer), d.date) : undefined,
    items: visibleFor(d.blocks, ids).filter((b) => b.level !== 'travel')
      .filter((b) => !hidePets || b.sourceType !== 'routine' || byId.get(b.memberId)?.kind !== 'pet' || b.severity === 'conflict' || (ids?.has(b.memberId) && filter.length === 1))
      .map((b) => {
      const caring = !!viewer && b.caregiverId === viewer && b.memberId !== viewer;
      const owner = byId.get(b.memberId);
      return { b, caring, color: owner?.color ?? '#888', sub: b.caregiverId ? `con ${byId.get(caring ? b.memberId : b.caregiverId)?.name}` : owner?.name, draggable: canMove(data, b) };
    }),
  }));
  return <TimeGrid columns={columns} nowLine={{ date: today, min: nowMin }} onOpen={onOpen} onDrop={(b, date, start) => onDrop(b, date, start)} onResize={onResize} minColWidth={tall ? 96 : 78} onExternalDrop={onExternalDrop} onCreate={onCreate && ((c, s) => onCreate(c.date, s, viewer))} tall={tall} wrap
    hint={t('Mantén pulsado un bloque para llevarlo a otra hora u otro día. Toca un día para verlo entero. Toca dos veces un hueco para añadir.')} />;
}

/** Mes: cuánto hay cada día y dónde hay avisos. Toca un día para abrirlo. */
export function MonthView({ data, filter, byId, today, month, setMonth, onPickDay }: {
  data: HouseData; filter: string[]; byId: Map<string, Member>; today: string;
  month: string; setMonth: (m: string) => void; onPickDay: (date: string) => void;
}) {
  const ids = filter.length ? new Set(filter) : null;
  const first = `${month}-01`;
  const gridStart = startOfWeek(first);
  const weeks = useMemo(() => {
    const out: WeekPlan[] = [];
    for (let w = 0; w < 6; w++) {
      const ws = addDays(gridStart, 7 * w);
      if (w > 3 && !ws.startsWith(month)) break;
      out.push(buildWeek({ ...data, weekStart: ws, today }));
    }
    return out;
  }, [data, gridStart, month, today]);
  const [y, m] = month.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shiftMonth = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  return (
    <div className="card p-3">
      <div className="flex items-center justify-between mb-2">
        <button className="w-9 h-9 rounded-full panel flex items-center justify-center" onClick={() => shiftMonth(-1)} aria-label={t('Mes anterior')}><Icon name="left" size={16} /></button>
        <span className="display font-bold first-letter:uppercase">{label}</span>
        <button className="w-9 h-9 rounded-full panel flex items-center justify-center" onClick={() => shiftMonth(1)} aria-label={t('Mes siguiente')}><Icon name="right" size={16} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold muted mb-1">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => <span key={d}>{S.weekdaysShort[d]}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flatMap((w) => w.days).map((d) => {
          const blocks = visibleFor(d.blocks, ids).filter((b) => b.level !== 'travel');
          const inMonth = d.date.startsWith(month);
          const who = [...new Set(blocks.flatMap((b) => [b.memberId, b.caregiverId]).filter(Boolean) as string[])].slice(0, 4);
          return (
            <button key={d.date} onClick={() => onPickDay(d.date)}
              className="rounded-xl min-h-[4.2rem] p-1 flex flex-col items-center gap-1"
              style={{ background: d.date === today ? 'var(--brand-soft)' : 'var(--bg)', opacity: inMonth ? 1 : 0.4, boxShadow: d.hasConflict ? 'inset 0 0 0 1.5px var(--conflict)' : undefined }}>
              <span className="text-sm font-bold" style={{ color: d.date === today ? 'var(--brand)' : undefined }}>{Number(d.date.slice(8))}</span>
              <span className="flex flex-wrap justify-center gap-0.5">
                {who.map((id) => <span key={id} className="w-1.5 h-1.5 rounded-full" style={{ background: byId.get(id)?.color }} />)}
              </span>
              {blocks.length > 0 && <span className="text-[10px] muted mono">{blocks.length}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-xs muted mt-2">Los puntos son los miembros con algo ese día; el número, cuántas cosas. Con borde rojo, hay un aviso.</p>
    </div>
  );
}

export function useMonthState(today: string) {
  return useState(today.slice(0, 7));
}
