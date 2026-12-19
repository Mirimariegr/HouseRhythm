import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { HouseData, Member, ScheduledBlock, Template } from '../core/model';
import { buildWeek } from '../core/planner/buildWeek';
import { nowIn } from '../core/time';

export type EntryKind = 'commitment' | 'routine' | 'task';
export interface EntryRequest {
  kind?: EntryKind;
  /** id del elemento a editar */
  editId?: string;
  template?: Template;
  date?: string;
  memberId?: string;
  /** Para crear una tarea vinculada a una lista. */
  listId?: string;
  /** La fecha solo indica la semana (tarea «esa semana», no un día concreto). */
  weekOnly?: boolean;
  title?: string;
  icon?: string;
  /** Hora de inicio («HH:MM»): al tocar dos veces un hueco de la agenda. */
  start?: string;
}

export interface Ui {
  openEntry: (req: EntryRequest) => void;
  /** La única puerta para añadir: organizador + «Añadirlo yo» (con req, el formulario sale ya orientado). */
  openAdd: (req?: EntryRequest) => void;
  openBlock: (b: ScheduledBlock) => void;
  openMember: (m?: Member) => void;
  openTemplate: (t?: Template) => void;
  goto: (tab: Tab, date?: string) => void;
  openList: (listId: string) => void;
  /** Abre el organizador; con mensaje, lo envía directamente. */
  /** label: texto corto que se ve en el chat en lugar del mensaje completo. */
  openOrganizer: (message?: string, weekStart?: string, label?: string) => void;
  /** Marcar una ausencia (viaje, residencia…). */
  openAbsence: (memberId?: string) => void;
  /** Puesta en marcha guiada paso a paso. */
  openSetup: () => void;
  /** «Organizar la semana»: 5 minutos guiados. */
  openPlanWeek: () => void;
  /** Nueva tarea de casa. */
  openChore: () => void;
  openTrip: (tripId: string) => void;
  /** Cambiar un bloque de día u hora (pregunta «solo este día o todos» si se repite). */
  requestMove: (b: ScheduledBlock, date: string, start: number, end?: number, toDoer?: string) => void;
  /** Abre la agenda filtrada por un miembro. */
  showMember: (id: string) => void;
}
export type Tab = 'now' | 'agenda' | 'casa' | 'tasks' | 'shop' | 'family' | 'settings' | 'more';

export const UiContext = createContext<Ui>(null as unknown as Ui);
export const useUi = () => useContext(UiContext);

/** Reloj de la casa (se actualiza cada 30 s). */
export function useClock(timezone: string) {
  const [now, setNow] = useState(() => nowIn(timezone));
  useEffect(() => {
    setNow(nowIn(timezone));
    const t = setInterval(() => setNow(nowIn(timezone)), 30_000);
    return () => clearInterval(t);
  }, [timezone]);
  return now;
}

const WIDE = '(min-width: 1024px)';
/** Pantalla grande (ordenador o tablet en horizontal): versión web más amplia. */
export function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(WIDE);
    if (!mq) return;
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export function useWeekPlan(data: HouseData, weekStart: string, today: string) {
  // Se recalcula cada 15 min para que las sugerencias de hoy no queden en horas pasadas.
  const clock = useClock(data.household.timezone);
  const nowMin = clock.date === today ? Math.ceil(clock.min / 15) * 15 : undefined;
  return useMemo(() => buildWeek({ ...data, weekStart, today, nowMin }), [data, weekStart, today, nowMin]);
}

export function useMembers(data: HouseData) {
  return useMemo(() => {
    const sorted = [...data.members].sort((a, b) => (a.kind === b.kind ? a.order - b.order : a.kind === 'person' ? -1 : 1));
    return { sorted, byId: new Map(data.members.map((m) => [m.id, m])), people: sorted.filter((m) => m.kind === 'person'), carers: sorted.filter((m) => m.kind === 'person' && m.canCare) };
  }, [data.members]);
}
