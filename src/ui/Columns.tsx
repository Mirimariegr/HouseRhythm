import { canMove } from '../core/moveBlock';
import { t } from '../i18n';
import { awayLabel, isAway, type DayPlan, type HouseData, type Member, type ScheduledBlock } from '../core/model';
import { Avatar } from './controls';
import { memberHeader, TimeGrid, type ExternalTask, type GridColumn } from './TimeGrid';

/** Día en columnas: una por miembro elegido. Se pueden arrastrar bloques a otra hora. */
export function Columns({ day, members, byId, data, nowMin, onOpen, onDrop, onResize, onExternalDrop, tall, onCreate }: {
  onCreate?: (date: string, start: number, memberId?: string) => void;
  onResize?: (b: ScheduledBlock, start: number, end: number) => void;
  onExternalDrop?: (t: ExternalTask, col: GridColumn, start: number) => void;
  tall?: boolean;
  day: DayPlan;
  members: Member[];
  byId: Map<string, Member>;
  data: HouseData;
  nowMin?: number;
  onOpen: (b: ScheduledBlock) => void;
  onDrop: (b: ScheduledBlock, date: string, start: number, end?: number, toDoer?: string) => void;
}) {
  const columns: GridColumn[] = members.map((m) => ({
    key: m.id,
    date: day.date,
    header: memberHeader(m, isAway(m, day.date), <Avatar member={m} size={24} />),
    blocked: awayLabel(m, day.date),
    items: day.blocks
      .filter((b) => b.memberId === m.id || (b.caregiverId === m.id && b.memberId !== m.id))
      .map((b) => {
        const caring = b.memberId !== m.id;
        const owner = byId.get(b.memberId);
        return {
          b,
          caring,
          color: (caring ? owner?.color : m.color) ?? '#888',
          sub: caring && owner ? `con ${owner.name}` : b.caregiverId ? `con ${byId.get(b.caregiverId)?.name}` : undefined,
          draggable: canMove(data, b),
        };
      }),
  }));
  return <TimeGrid columns={columns} nowLine={nowMin !== undefined ? { date: day.date, min: nowMin } : undefined} onOpen={onOpen} onDrop={(b, date, start, toKey) => onDrop(b, date, start, undefined, toKey)} onResize={onResize} onExternalDrop={onExternalDrop} onCreate={onCreate && ((c, s) => onCreate(c.date, s, c.key))} tall={tall} minColWidth={tall ? 140 : 98}
    hint={t('Una columna por persona; rayado: a quién acompaña. Mantén pulsado un bloque para cambiarlo de hora o pasárselo a otra persona. Toca dos veces un hueco para añadir.')} />;
}
