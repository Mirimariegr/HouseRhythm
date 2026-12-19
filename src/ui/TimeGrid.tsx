import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import type { Member, ScheduledBlock } from '../core/model';
import { fmt } from '../core/time';

const PX = 1.1; // píxeles por minuto
const MIN_H = 20;
const SNAP = 15;
const HOLD_MS = 450;
/** Mientras se arrastra, el dedo no hace scroll. Fuera del componente: tiene que ser siempre la misma función para poder quitarla. */
const blockTouchMove = (e: TouchEvent) => e.preventDefault();

export interface GridItem {
  b: ScheduledBlock;
  color: string;
  caring?: boolean;
  /** Texto pequeño bajo el título («con Sansa»). */
  sub?: string;
  draggable?: boolean;
}
export interface GridColumn {
  key: string;
  date: string;
  header: ReactNode;
  items: GridItem[];
  /** Día bloqueado (ausencia): se ve rayado con este texto. */
  blocked?: string;
}

/** Tarea que se arrastra desde fuera (panel «Por organizar» en el ordenador). */
export interface ExternalTask { id: string; title: string; icon?: string; durationMin: number }
let external: ExternalTask | null = null;
export const TASK_MIME = 'application/x-houserhythm-task';
export function startTaskDrag(e: React.DragEvent, t: ExternalTask) {
  external = t;
  e.dataTransfer.setData(TASK_MIME, t.id);
  e.dataTransfer.setData('text/plain', t.title);
  e.dataTransfer.effectAllowed = 'move';
}
export function endTaskDrag() { external = null; }

interface Placed extends GridItem { lane: number; lanes: number }

function lay(items: GridItem[]): Placed[] {
  const sorted = [...items].sort((x, y) => x.b.start - y.b.start || y.b.end - x.b.end);
  const out: Placed[] = [];
  let group: Placed[] = [];
  let groupEnd = -1;
  const visEnd = (b: ScheduledBlock) => Math.max(b.end, b.start + MIN_H / PX);
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => (g.lanes = lanes));
    out.push(...group);
    group = [];
  };
  for (const it of sorted) {
    if (it.b.start >= groupEnd && group.length) flush();
    const ends: number[] = [];
    group.forEach((g) => (ends[g.lane] = Math.max(ends[g.lane] ?? -1, visEnd(g.b))));
    let lane = ends.findIndex((e) => e <= it.b.start);
    if (lane < 0) lane = ends.length;
    group.push({ ...it, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, visEnd(it.b));
  }
  if (group.length) flush();
  return out;
}

interface Drag {
  item: GridItem;
  col: number;
  /** Columna de la que salió (para saber si se ha pasado a otra persona). */
  fromCol: number;
  minute: number;
  grabOffset: number; // minutos entre el inicio del bloque y donde se agarró
}

/**
 * Rejilla de horas con columnas (personas o días). Mantén pulsado un bloque para arrastrarlo
 * a otra hora (u otro día, si las columnas son días).
 */
export function TimeGrid({ columns, nowLine, onOpen, onDrop, onResize, minColWidth = 98, hint, onExternalDrop, tall, wrap, onCreate }: {
  /** Doble toque en un hueco vacío: crear algo en esa columna a esa hora. */
  onCreate?: (col: GridColumn, start: number) => void;
  /** Cambiar la duración arrastrando el borde de arriba o de abajo. */
  onResize?: (b: ScheduledBlock, start: number, end: number) => void;
  /** Columnas estrechas (semana): el título ocupa varias líneas y la hora va debajo si cabe. */
  wrap?: boolean;
  columns: GridColumn[];
  onExternalDrop?: (t: ExternalTask, col: GridColumn, start: number) => void;
  /** Más alta (pantallas grandes). */
  tall?: boolean;
  nowLine?: { date: string; min: number };
  onOpen: (b: ScheduledBlock) => void;
  /** toKey: la columna de destino si es otra (en la vista por personas, a quién se pasa). */
  onDrop?: (b: ScheduledBlock, date: string, start: number, toKey?: string) => void;
  minColWidth?: number;
  hint?: string;
}) {
  const all = columns.flatMap((c) => c.items.map((i) => i.b));
  const from = Math.min(6 * 60, ...all.map((b) => Math.floor(b.start / 60) * 60));
  const to = Math.max(22 * 60, ...all.map((b) => Math.ceil(b.end / 60) * 60));
  const height = (to - from) * PX;
  const y = (min: number) => (min - from) * PX;
  const hours: number[] = [];
  for (let h = from; h <= to; h += 60) hours.push(h);

  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ext, setExt] = useState<{ col: number; minute: number; t: ExternalTask } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  // Estirar o acortar desde un borde.
  const [resize, setResize] = useState<{ id: string; edge: 'top' | 'bottom'; start: number; end: number } | null>(null);
  const resizeRef = useRef<typeof resize>(null);
  const resizeHold = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const minuteAt = (clientY: number) => {
    const r = body.current!.getBoundingClientRect();
    return Math.round((from + (clientY - r.top) / PX) / SNAP) * SNAP;
  };
  const justDropped = useRef(false);
  const lastTap = useRef<{ t: number; x: number; y: number; col: string } | null>(null);
  const tapEmpty = (e: React.PointerEvent, c: GridColumn) => {
    if (!onCreate || e.target !== e.currentTarget || drag || resize) return;
    const now = Date.now();
    const p = lastTap.current;
    if (p && p.col === c.key && now - p.t < 400 && Math.abs(p.x - e.clientX) < 30 && Math.abs(p.y - e.clientY) < 30) {
      lastTap.current = null;
      const r = body.current!.getBoundingClientRect();
      const raw = from + (e.clientY - r.top) / PX;
      onCreate(c, Math.max(0, Math.min(23 * 60 + 30, Math.floor(raw / 30) * 30)));
    } else lastTap.current = { t: now, x: e.clientX, y: e.clientY, col: c.key };
  };
  const press = useRef<{ x: number; y: number; timer?: ReturnType<typeof setTimeout>; started: boolean; moved: boolean } | null>(null);
  const firstStart = all.length ? Math.min(...all.map((b) => b.start)) : from;
  const focus = nowLine && columns.some((c) => c.date === nowLine.date) && nowLine.min >= from && nowLine.min <= to ? nowLine.min - 45 : firstStart - 15;
  const colKeys = columns.map((c) => c.key).join(',');

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = Math.max(0, y(focus));
  }, [colKeys]);

  const posToSlot = (clientX: number, clientY: number, grab: number) => {
    const r = body.current!.getBoundingClientRect();
    const colW = (r.width - 40) / columns.length;
    const col = Math.min(columns.length - 1, Math.max(0, Math.floor((clientX - r.left - 40) / colW)));
    const raw = from + (clientY - r.top) / PX - grab;
    const minute = Math.min(to - SNAP, Math.max(from, Math.round(raw / SNAP) * SNAP));
    return { col, minute };
  };

  const endDrag = () => {
    document.removeEventListener('touchmove', blockTouchMove);
    dragRef.current = null;
    setDrag(null);
  };

  const begin = (item: GridItem, col: number, _clientX: number, clientY: number) => {
    const r = body.current!.getBoundingClientRect();
    const grab = Math.max(0, from + (clientY - r.top) / PX - item.b.start);
    const d: Drag = { item, col, fromCol: col, minute: item.b.start, grabOffset: grab };
    dragRef.current = d;
    setDrag(d);
    document.addEventListener('touchmove', blockTouchMove, { passive: false });
    if ('vibrate' in navigator) navigator.vibrate?.(12);
  };

  useEffect(() => () => document.removeEventListener('touchmove', blockTouchMove), []);

  const autoScroll = (clientY: number) => {
    const el = scroller.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (clientY < r.top + 40) el.scrollTop -= 12;
    else if (clientY > r.bottom - 40) el.scrollTop += 12;
  };

  return (
    <div className="card overflow-hidden select-none">
      <div ref={scroller} className="overflow-auto lg:overscroll-contain" style={{ maxHeight: tall ? 'calc(100dvh - 230px)' : 'min(68dvh, 620px)' }}>
        <div style={{ minWidth: 40 + columns.length * minColWidth }}>
          <div className="sticky top-0 z-20 flex border-b line" style={{ background: 'var(--card)' }}>
            <div className="w-10 shrink-0" />
            {columns.map((c) => (
              <div key={c.key} className="flex-1 min-w-0 px-1 py-1.5 border-l line">{c.header}</div>
            ))}
          </div>
          <div ref={body} className="relative flex" style={{ height }}
            onDragOver={(e) => {
              if (!onExternalDrop || !external || !e.dataTransfer.types.includes(TASK_MIME)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              const s = posToSlot(e.clientX, e.clientY, 0);
              autoScroll(e.clientY);
              if (!ext || ext.col !== s.col || ext.minute !== s.minute) setExt({ ...s, t: external });
            }}
            onDragLeave={(e) => { if (!body.current?.contains(e.relatedTarget as Node)) setExt(null); }}
            onDrop={(e) => {
              if (!onExternalDrop || !external) return;
              e.preventDefault();
              const s = posToSlot(e.clientX, e.clientY, 0);
              onExternalDrop(external, columns[s.col], s.minute);
              external = null;
              setExt(null);
            }}>
            <div className="w-10 shrink-0 relative">
              {hours.map((h) => (
                <span key={h} className="absolute right-1.5 mono text-[10px] muted -translate-y-1/2" style={{ top: y(h) }}>{fmt(h).slice(0, 2)}</span>
              ))}
            </div>
            {hours.map((h) => <span key={h} className="absolute left-10 right-0 h-px" style={{ top: y(h), background: 'var(--line)' }} />)}
            {columns.map((c, ci) => (
              <div key={c.key} className="relative flex-1 min-w-0 border-l line" onPointerUp={(e) => tapEmpty(e, c)} style={onCreate ? { touchAction: 'manipulation' } : undefined}>
                {c.blocked && (
                  <div className="absolute inset-0 z-[1] pointer-events-none" aria-label={c.blocked}
                    style={{ background: 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--muted) 14%, transparent) 0 6px, transparent 6px 14px)' }}>
                    <span className="sticky top-12 block mx-1 mt-1 rounded-md px-1.5 py-1 text-[11px] font-bold text-center" style={{ background: 'var(--sun-soft)', color: 'var(--warn)' }}>✈️ {c.blocked}</span>
                  </div>
                )}
                {lay(c.items.map((it) => (resize && it.b.id === resize.id ? { ...it, b: { ...it.b, start: resize.start, end: resize.end } } : it))).map((it) => {
                  const { b, color, caring, lane, lanes } = it;
                  const h = Math.max(MIN_H, (b.end - b.start) * PX - 2);
                  const tiny = h < 36;
                  const conflict = b.severity === 'conflict';
                  const dragging = drag?.item.b.id === b.id;
                  return (
                    <button
                      key={b.id}
                      className={`absolute rounded-lg px-1.5 text-left overflow-hidden flex flex-col justify-start ${caring ? 'care-stripes' : ''}`}
                      style={{
                        top: y(b.start) + 1, height: h,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`,
                        background: `color-mix(in srgb, ${color} ${caring ? 14 : 24}%, var(--card))`,
                        boxShadow: conflict ? 'inset 0 0 0 2px var(--conflict)' : b.suggested ? 'none' : `inset 0 0 0 1px color-mix(in srgb, ${color} 45%, transparent)`,
                        outline: b.suggested && !conflict ? `1.5px dashed color-mix(in srgb, ${color} 70%, transparent)` : undefined,
                        outlineOffset: -1.5,
                        opacity: dragging ? 0.35 : b.level === 'travel' ? 0.7 : 1,
                        WebkitTouchCallout: 'none',
                      }}
                      title={`${fmt(b.start)}–${fmt(b.end)} ${b.icon ?? ''} ${b.title}${it.sub ? ` · ${it.sub}` : ''}${b.warning ? `\n⚠️ ${b.warning}` : ''}${it.draggable ? '\n' + t('(mantén pulsado para mover)') : ''}`}
                      onContextMenu={(e) => it.draggable && e.preventDefault()}
                      onPointerDown={(e) => {
                        if (!it.draggable || !onDrop) return;
                        // Con el dedo no se «captura» el toque hasta que empieza a arrastrar: si no, en iPhone no se puede hacer scroll.
                        const el = e.currentTarget as HTMLElement;
                        const id = e.pointerId;
                        const capture = () => { try { el.setPointerCapture(id); } catch { /* el toque ya acabó */ } };
                        const p = { x: e.clientX, y: e.clientY, started: false, moved: false } as NonNullable<typeof press.current>;
                        press.current = p;
                        if (e.pointerType === 'mouse') capture();
                        else {
                          p.timer = setTimeout(() => {
                            if (press.current === p && !p.moved) { capture(); p.started = true; begin(it, ci, p.x, p.y); }
                          }, HOLD_MS);
                        }
                      }}
                      onPointerMove={(e) => {
                        const p = press.current;
                        if (!p) return;
                        const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
                        if (!p.started) {
                          if (e.pointerType === 'mouse' && dist > 5) { p.started = true; begin(it, ci, p.x, p.y); }
                          else if (dist > 8) { p.moved = true; clearTimeout(p.timer); }
                          return;
                        }
                        const d = dragRef.current;
                        if (!d) return;
                        const slot = posToSlot(e.clientX, e.clientY, d.grabOffset);
                        const nd = { ...d, ...slot };
                        dragRef.current = nd;
                        setDrag(nd);
                        autoScroll(e.clientY);
                      }}
                      onPointerUp={() => {
                        const p = press.current;
                        press.current = null;
                        clearTimeout(p?.timer);
                        const d = dragRef.current;
                        if (p?.started && d) {
                          justDropped.current = true;
                          setTimeout(() => (justDropped.current = false), 400);
                          endDrag();
                          const toKey = d.col !== d.fromCol ? columns[d.col].key : undefined;
                          if (d.minute !== b.start || columns[d.col].date !== b.date || toKey) onDrop?.(b, columns[d.col].date, d.minute, toKey);
                        }
                      }}
                      onPointerCancel={() => { clearTimeout(press.current?.timer); press.current = null; endDrag(); }}
                      onClick={(e) => {
                        if (dragRef.current || press.current?.started || justDropped.current) { e.preventDefault(); return; }
                        onOpen(b);
                      }}
                    >
                      {onResize && it.draggable && h >= 26 && (['top', 'bottom'] as const).map((edge) => (
                        <span key={edge} role="slider" aria-label={edge === 'top' ? t('Cambiar la hora de empezar') : t('Cambiar la hora de terminar')}
                          aria-valuetext={fmt(edge === 'top' ? b.start : b.end)}
                          className={`resize-handle absolute left-0 right-0 z-[2] flex justify-center ${edge === 'top' ? 'top-0 items-start' : 'bottom-0 items-end'}`}
                          style={{ height: 10, cursor: 'ns-resize' }}
                          onClick={(e) => { e.stopPropagation(); e.preventDefault(); }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const el = e.currentTarget as HTMLElement;
                            const id = e.pointerId;
                            const startResize = () => {
                              try { el.setPointerCapture(id); } catch { /* el toque ya acabó */ }
                              const r = { id: b.id, edge, start: b.start, end: b.end };
                              resizeRef.current = r;
                              setResize(r);
                              document.addEventListener('touchmove', blockTouchMove, { passive: false });
                              if (e.pointerType !== 'mouse') navigator.vibrate?.(12);
                            };
                            // Con el dedo: mantener pulsado, para que deslizar siga siendo hacer scroll.
                            if (e.pointerType === 'mouse') startResize();
                            else resizeHold.current = { x: e.clientX, y: e.clientY, timer: setTimeout(startResize, HOLD_MS) };
                          }}
                          onPointerMove={(e) => {
                            const hold = resizeHold.current;
                            if (hold && !resizeRef.current && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) { clearTimeout(hold.timer); resizeHold.current = null; }
                            const r = resizeRef.current;
                            if (!r) return;
                            const m = minuteAt(e.clientY);
                            const next = r.edge === 'top'
                              ? { ...r, start: Math.max(from, Math.min(r.end - SNAP, m)) }
                              : { ...r, end: Math.min(24 * 60, Math.max(r.start + SNAP, m)) };
                            if (next.start !== r.start || next.end !== r.end) { resizeRef.current = next; setResize(next); }
                            autoScroll(e.clientY);
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            const tapped = resizeHold.current; // tocar sin mantener: abrir el bloque
                            clearTimeout(tapped?.timer); resizeHold.current = null;
                            const r = resizeRef.current;
                            if (!r) { if (tapped) onOpen(b); return; }
                            resizeRef.current = null;
                            setResize(null);
                            document.removeEventListener('touchmove', blockTouchMove);
                            justDropped.current = true;
                            setTimeout(() => (justDropped.current = false), 400);
                            const orig = c.items.find((x) => x.b.id === r?.id)?.b;
                            if (r && orig && (r.start !== orig.start || r.end !== orig.end)) onResize(orig, r.start, r.end);
                          }}
                          onPointerCancel={() => { clearTimeout(resizeHold.current?.timer); resizeHold.current = null; resizeRef.current = null; setResize(null); document.removeEventListener('touchmove', blockTouchMove); }}>
                          <span className="block w-6 h-1 rounded-full mt-0.5 mb-0.5" style={{ background: `color-mix(in srgb, ${color} 70%, transparent)` }} />
                        </span>
                      ))}
                      {resize?.id === b.id && (
                        <span className="absolute right-1 z-[3] mono text-[10px] font-bold rounded px-1" style={{ [resize.edge === 'top' ? 'top' : 'bottom']: 10, background: 'var(--ink)', color: 'var(--bg)' }}>
                          {fmt(resize.start)}–{fmt(resize.end)}
                        </span>
                      )}
                      {wrap ? (
                        <>
                          <span className={`block text-[11px] leading-[13px] pt-0.5 font-semibold break-words hyphens-auto ${b.done ? 'line-through' : ''}`}
                            style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: Math.max(1, Math.floor((h - (h >= 52 ? 16 : 4)) / 13)), overflow: 'hidden' }}>
                            {b.icon} {b.title}
                          </span>
                          {h >= 52 && <span className="block text-[10px] mono muted mt-auto pb-0.5 truncate">{fmt(b.start)}{it.sub ? ` · ${it.sub}` : ''}</span>}
                        </>
                      ) : (
                        <>
                          <span className={`block leading-tight ${tiny ? 'text-[11px] truncate pt-0.5' : 'text-xs pt-1'}`}>
                            <span className="mono muted">{fmt(b.start)}</span>{' '}
                            <span className={`font-semibold ${b.done ? 'line-through' : ''}`}>{b.icon} {b.title}</span>
                          </span>
                          {!tiny && it.sub && <span className="block text-[11px] muted truncate">{it.sub}</span>}
                        </>
                      )}
                    </button>
                  );
                })}
                {nowLine && nowLine.date === c.date && nowLine.min >= from && nowLine.min <= to && (
                  <span className="absolute left-0 right-0 h-0.5 z-[5] pointer-events-none" style={{ top: y(nowLine.min), background: 'var(--sun)' }} aria-label={t('ahora')} />
                )}
              </div>
            ))}
            {ext && (
              <div className="absolute z-30 rounded-lg px-1.5 pointer-events-none" style={{
                top: y(ext.minute) + 1,
                height: Math.max(MIN_H, ext.t.durationMin * PX - 2),
                left: `calc(40px + ${ext.col} * ((100% - 40px) / ${columns.length}) + 2px)`,
                width: `calc((100% - 40px) / ${columns.length} - 4px)`,
                background: 'color-mix(in srgb, var(--brand) 25%, var(--card))',
                boxShadow: 'inset 0 0 0 2px var(--brand)',
              }}>
                <span className="block text-xs font-bold pt-1 mono">{fmt(ext.minute)}–{fmt(ext.minute + ext.t.durationMin)}</span>
                <span className="block text-[11px] truncate">{ext.t.icon} {ext.t.title}</span>
              </div>
            )}
            {drag && (
              <div className="absolute z-30 rounded-lg px-1.5 pointer-events-none" style={{
                top: y(drag.minute) + 1,
                height: Math.max(MIN_H, (drag.item.b.end - drag.item.b.start) * PX - 2),
                left: `calc(40px + ${drag.col} * ((100% - 40px) / ${columns.length}) + 2px)`,
                width: `calc((100% - 40px) / ${columns.length} - 4px)`,
                background: `color-mix(in srgb, ${drag.item.color} 40%, var(--card))`,
                boxShadow: '0 8px 20px rgba(0,0,0,.2), inset 0 0 0 2px var(--ink)',
              }}>
                <span className="block text-xs font-bold pt-1 mono">{fmt(drag.minute)}–{fmt(drag.minute + drag.item.b.end - drag.item.b.start)}</span>
                <span className="block text-[11px] truncate">{drag.item.b.title}</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="text-xs muted px-3 py-2 border-t line">{hint ?? t('Mantén pulsado un bloque para moverlo. Toca para ver detalles.{v0}', { v0: onCreate ? ' Toca dos veces un hueco para añadir.' : '' })}</p>
    </div>
  );
}

export function memberHeader(m: Member, away: boolean, avatar: ReactNode) {
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      {avatar}
      <span className="min-w-0">
        <span className="block text-sm font-semibold truncate leading-tight">{m.name}</span>
        {away && <span className="block text-[10px] font-bold warn leading-tight">{m.inactive ? t('Inactivo') : t('Fuera')}</span>}
      </span>
    </span>
  );
}
