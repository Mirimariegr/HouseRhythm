import type { Commitment, DateStr, Household, Member, Routine, RoutineException, Task, Template, WeekPlan } from '../model';
import { weekDates } from '../time';
import { newDay, type PlanCtx } from './context';
import { placeCommitments } from './expandCommitments';
import { placeRoutines } from './placeRoutines';
import { placeTasks } from './placeTasks';

export interface BuildWeekInput {
  household: Household;
  members: Member[];
  templates?: Template[];
  routines: Routine[];
  exceptions: RoutineException[];
  commitments: Commitment[];
  tasks: Task[];
  /** Primer día de la semana (lunes). */
  weekStart: DateStr;
  /** Hoy, en la zona horaria de la casa. */
  today: DateStr;
  /** Minuto actual de hoy: las sugerencias de hoy no se ponen en horas que ya han pasado. */
  nowMin?: number;
}

const LEVEL_ORDER = { travel: 0, fixed: 1, priorityRoutine: 2, routine: 3, flexible: 4 } as const;

/**
 * Planificador: función pura. Mismos datos → misma semana.
 * 1. Compromisos fijos (semanales, nocturnos partidos, desplazamientos).
 * 2. Rutinas (prioritarias primero) con acompañante.
 * 3. Tareas flexibles en los huecos.
 */
export function buildWeek(input: BuildWeekInput): WeekPlan {
  const members = [...input.members].sort((a, b) => a.order - b.order);
  const plan: PlanCtx = {
    members: new Map(members.map((m) => [m.id, m])),
    people: members.filter((m) => m.kind === 'person'),
    carers: members.filter((m) => m.kind === 'person' && m.canCare),
  };

  const days = weekDates(input.weekStart).map((date) => {
    const day = newDay(date);
    placeCommitments(day, plan, input.commitments);
    placeRoutines(day, plan, input.routines, input.exceptions);
    return day;
  });

  const { unplaced: unplacedTasks, pending: pendingTasks } = placeTasks(days, plan, input.household, input.tasks, input.weekStart, input.today, input.nowMin);

  return {
    weekStart: input.weekStart,
    unplacedTasks,
    pendingTasks,
    days: days.map((d) => {
      const blocks = d.blocks.sort((a, b) => a.start - b.start || LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.end - b.end);
      return { date: d.date, blocks, hasConflict: blocks.some((b) => b.severity === 'conflict') };
    }),
  };
}
