import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MicButton } from './Voice';
import { awaitingAccount } from '../core/pending';
import type { HouseData, WeekPlan } from '../core/model';
import { describeChange, proposalToItem, similarTask, type OrganizerReply, type ProposedBlock } from '../core/proposal';
import { computeInsights } from '../core/insights';
import { addDays, fmt } from '../core/time';
import { S, lang, shortDate, t, t as tx } from '../i18n';
import { supabase } from '../data/supabaseClient';
import { hideToast, remove, showToast, upsert } from '../store';
import type { CollectionName } from '../core/model';
import { Avatar, Sheet } from './controls';
import { useMembers, useUi } from './ctx';
import { Icon } from './icons';

type Msg = { role: 'user' | 'assistant'; text: string; sent?: string; reply?: OrganizerReply };

export interface OrganizerStage {
  /** Instrucciones extra para este paso (no se ven en el chat). */
  preface?: string;
  intro?: ReactNode;
  ideas?: string[];
  placeholder?: string;
}

const IDEAS = [
  tx('Revisa cómo va y propón ajustes de horario'),
  tx('Toca asignar las tareas pendientes'),
  tx('Organízame mañana con huecos para descansar'),
  tx('Añade 6 horas de trabajo esta semana en bloques cortos'),
  tx('Sansa tiene veterinario el viernes a las 10, va Cristian'),
  tx('Cocinar dos veces esta semana, una hora cada vez'),
];

/** Lo que el organizador necesita saber: miembros, biblioteca y la agenda de la semana (compacta). */
function buildContext(data: HouseData, plan: WeekPlan, today: string, nowMin: number, meId: string | null) {
  const name = (id?: string) => data.members.find((m) => m.id === id)?.name;
  return {
    today,
    now: fmt(nowMin),
    weekday_today: S.weekdaysLong[new Date(`${today}T12:00:00Z`).getUTCDay()],
    timezone: data.household.timezone,
    me: meId ? { id: meId, name: name(meId) } : null,
    members: data.members.map((m) => ({
      id: m.id, name: m.name, kind: m.kind, adult: m.canCare, priority: m.isPriority,
      has_account: m.kind === 'person' && m.canCare ? !awaitingAccount(m) : undefined,
      inactive: !!m.inactive, away: (m.absences ?? []).map((a) => `${a.from}..${a.to}${a.note ? ` (${a.note})` : ''}`),
    })),
    fixed_items: [
      ...data.commitments.map((c) => ({ id: c.id, kind: 'commitment', title: c.title, memberId: c.memberId, start: c.start, end: c.end, repeats: c.repeatWeekly ? (c.weekdays?.length ? c.weekdays : 'mismo día cada semana') : c.date })),
      ...data.routines.map((r) => ({ id: r.id, kind: 'routine', title: r.title, memberId: r.memberId, start: r.start, end: r.end, weekdays: r.weekdays.length ? r.weekdays : 'todos los días' })),
    ],
    insights: (() => {
      const ins = computeInsights(data, today, 28);
      return { highlights: ins.highlights, activities: ins.activities.slice(0, 20), people: ins.people, most_changed: ins.moved.slice(0, 10), logged: ins.logged };
    })(),
    // Tareas abiertas con su id: para cambiarlas (changeId) en vez de crear otra igual.
    open_tasks_rule: 'Para mover o cambiar una de open_tasks (p. ej. pasar la compra a otro día), devuelve un bloque con changeId = su id, kind task, date nueva y start/end nuevos. No crees otra tarea igual.',
    open_tasks: data.tasks.filter((t) => !t.done && !(t.date && t.date < today)).slice(0, 60).map((t) => ({
      id: t.id, title: t.title, durationMin: t.durationMin, date: t.date ?? null, week_of: t.weekOf ?? null,
      repeats: t.repeatWeekdays?.length ? t.repeatWeekdays : null, who: name(t.assigneeId ?? t.memberId) ?? 'sin asignar',
    })),
    pending_tasks: plan.pendingTasks.map((t) => ({ id: t.id, title: t.title, durationMin: t.durationMin, date: t.date ?? null, responsables: t.candidates?.map((c) => name(c)) ?? 'cualquier adulto' })),
    library: data.templates.map((t) => ({ name: t.name, kind: t.kind, start: t.start, end: t.end, durationMin: t.durationMin, member: name(t.memberId) })),
    week: plan.days.map((d) => ({
      date: d.date,
      blocks: d.blocks.map((b) => `${fmt(b.start)}-${fmt(b.end)} ${name(b.memberId)}: ${b.title}${b.caregiverId ? ` (con ${name(b.caregiverId)})` : ''}${b.severity === 'conflict' ? ' [CONFLICTO]' : ''}`),
    })),
    // Para «copia lo de la semana pasada»: lo suelto (no repetido) de la semana anterior a la que se ve.
    previous_week_one_offs: (() => {
      const ws = plan.days[0]?.date ?? today;
      const from = addDays(ws, -7);
      const to = addDays(ws, -1);
      return [
        ...data.commitments.filter((c) => !c.repeatWeekly && c.date >= from && c.date <= to)
          .map((c) => ({ kind: 'commitment', title: c.title, memberId: c.memberId, date: c.date, start: c.start, end: c.end, withId: c.needsCare ? c.caregiverId ?? 'auto' : null })),
        ...data.tasks.filter((t) => !t.repeatWeekdays?.length && ((t.date && t.date >= from && t.date <= to) || t.weekOf === from))
          .map((t) => ({ kind: 'task', title: t.title, memberId: t.assigneeId ?? t.memberId ?? 'unassigned', date: t.date ?? null, durationMin: t.durationMin })),
      ];
    })(),
    week_shown: plan.days[0]?.date,
    not_placed: plan.unplacedTasks.map((u) => tx('{title}: faltan {remainingMin} min', { title: u.task.title, remainingMin: u.remainingMin })),
  };
}

function describe(p: ProposedBlock, name: (id?: string | null) => string | undefined): string {
  const who = p.withId && p.withId !== 'auto' ? ` · con ${name(p.withId)}` : p.withId === 'auto' ? tx(' · con quien esté libre') : '';
  if (p.changeId) return `para ${name(p.memberId)}`;
  if (p.taskId) return tx('para {name}', { name: name(p.memberId) }) + ' · ' + (p.date ? shortDate(p.date) : tx('esta semana')) + (p.start && p.end ? ` · ${p.start}–${p.end}` : '');
  if (p.kind === 'task') return tx('{v0} min · {v1}{who}', { v0: p.durationMin ?? '?', v1: p.date ? shortDate(p.date) : 'esta semana', who });
  if (p.kind === 'routine') {
    const days = p.weekdays.length === 0 || p.weekdays.length === 7 ? tx('todos los días') : [1, 2, 3, 4, 5, 6, 0].filter((d) => p.weekdays.includes(d)).map((d) => S.weekdaysShort[d]).join(' ');
    return `${p.start}–${p.end} · ${days}${who}`;
  }
  return `${p.date ? shortDate(p.date) : '?'} · ${p.start}–${p.end}${p.repeatWeekly ? ' · cada semana' : ''}${who}`;
}

export function OrganizerSheet({ open, onClose, data, plan, today, nowMin, meId, initial, initialLabel, onManual }: {
  open: boolean; onClose: () => void; data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null; initial?: string; initialLabel?: string;
  /** Viene de «Añadir»: enlaces para hacerlo a mano o marcar una ausencia. */
  onManual?: () => void;
}) {
  const ui = useUi();
  return (
    <Sheet open={open} onClose={onClose} title={onManual ? tx('Añadir') : tx('Organizador')} wide>
      {open && onManual && (
        <div className="flex gap-2 mb-3">
          <button className="btn btn-ghost flex-1 !min-h-10 text-sm" onClick={onManual}><Icon name="edit" size={16} /> {t('Añadirlo yo')}</button>
          <button className="btn btn-ghost flex-1 !min-h-10 text-sm" onClick={() => { onClose(); ui.openAbsence(); }}>{t('✈️ Marcar ausencia')}</button>
        </div>
      )}
      {open && <Organizer data={data} plan={plan} today={today} nowMin={nowMin} meId={meId} initial={initial} initialLabel={initialLabel} onClose={onClose} />}
    </Sheet>
  );
}

export function Organizer({ data, plan, today, nowMin, meId, initial, initialLabel, stage, onClose }: { data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null; initial?: string; initialLabel?: string; stage?: OrganizerStage; onClose?: () => void }) {
  const { byId } = useMembers(data);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const name = (id?: string | null) => (id ? byId.get(id)?.name : undefined);
  const context = useMemo(() => buildContext(data, plan, today, nowMin, meId), [data, plan, today, nowMin, meId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [msgs, busy]);

  const sentInitial = useRef(false);
  useEffect(() => {
    if (initial && !sentInitial.current && supabase) {
      sentInitial.current = true;
      void send(initial, initialLabel);
    }
  });

  if (!supabase) {
    return (
      <div className="panel p-4">
        <p className="font-semibold mb-1">{t('Disponible con cuentas')}</p>
        <p className="text-sm muted">{t('El organizador habla con Claude desde el servidor de la casa, así que funciona en la app conectada a Supabase, no en esta versión de prueba.')}</p>
      </div>
    );
  }

  const send = async (q: string, label?: string) => {
    const message = q.trim();
    if (!message || busy) return;
    setErr('');
    setText('');
    const history = msgs.map((m) => ({ role: m.role, content: m.role === 'assistant' ? JSON.stringify(m.reply ?? { reply: m.text }) : m.sent ?? m.text }));
    const sent = stage?.preface ? `${stage.preface}\n\nLo que dice la persona:\n${message}` : message;
    const langNote = lang === 'en' ? '\n\n(Responde en inglés: la persona usa la app en inglés.)' : lang === 'nb' ? '\n\n(Responde en noruego bokmål: la persona usa la app en noruego.)' : '';
    setMsgs((x) => [...x, { role: 'user', text: label ?? message, sent }]);
    setBusy(true);
    try {
      const { data: res, error } = await supabase!.functions.invoke('organizer', { body: { message: sent + langNote, context, history } });
      if (error) {
        let detail = error.message;
        try {
          const body = await (error as { context?: Response }).context?.json();
          if (body?.error) detail = body.error;
        } catch { /* sin detalle */ }
        throw new Error(detail);
      }
      if (res?.error) throw new Error(res.error);
      const reply = res as OrganizerReply;
      setMsgs((x) => [...x, { role: 'assistant', text: reply.reply, reply }]);
    } catch (e) {
      setErr((e as Error).message || tx('No he podido hablar con el organizador.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {msgs.length === 0 && stage?.intro}
      {msgs.length === 0 && !stage && (
        <div>
          <p className="muted mb-3">{t('Cuéntame qué hay que organizar y te propongo añadir, mover o quitar cosas. Nada cambia hasta que tú lo confirmas, y todo se puede deshacer.')}</p>
          <div className="flex flex-col gap-2">
            {IDEAS.map((i) => (
              <button key={i} className="panel px-3 py-2.5 text-left text-sm" onClick={() => send(i)}>{i}</button>
            ))}
          </div>
        </div>
      )}

      {msgs.length === 0 && stage?.ideas && (
        <div className="flex flex-col gap-2">
          {stage.ideas.map((i) => <button key={i} className="panel px-3 py-2.5 text-left text-sm" onClick={() => setText(i)}>{i}</button>)}
        </div>
      )}

      {msgs.map((m, k) =>
        m.role === 'user' ? (
          <div key={k} className="self-end max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-[15px]" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>{m.text}</div>
        ) : (
          <Answer key={k} reply={m.reply!} data={data} today={today} meId={meId} name={name} byId={byId} onClose={onClose} />
        ),
      )}

      {busy && (
        <div className="self-start panel px-3.5 py-2.5 text-sm muted flex items-center gap-2">
          <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--brand)' }} /> {t('Mirando vuestra semana…')}
        </div>
      )}
      {err && <p className="conflict text-sm font-semibold">{err}</p>}
      <div ref={endRef} />

      <div className="sticky bottom-0 pt-2 flex gap-2" style={{ background: 'var(--bg)' }}>
        <textarea id="organizer-input" className="field min-h-12 max-h-32" rows={1} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text); } }}
          placeholder={stage?.placeholder ?? tx('Ej.: el jueves tengo reunión de 10 a 11')} />
        <MicButton value={text} onText={setText} onError={setErr} />
        <button className="btn btn-primary !px-3.5" disabled={busy || !text.trim()} onClick={() => send(text)} aria-label={t('Enviar')}><Icon name="right" size={20} /></button>
      </div>
    </div>
  );
}

function Answer({ reply, data, today, meId, name, byId, onClose }: {
  reply: OrganizerReply; data: HouseData; today: string; meId: string | null;
  name: (id?: string | null) => string | undefined; byId: Map<string, import('../core/model').Member>;
  onClose?: () => void;
}) {
  const ui = useUi();
  const checks = useMemo(() => reply.blocks.map((b) => proposalToItem(b, data, today, meId ?? undefined)), [reply, data, today, meId]);
  // Propuestas nuevas que parecen una tarea que ya existe: se ofrece cambiar esa en vez de crear otra.
  const [twins] = useState(() => reply.blocks.map((b, i) => (b.kind === 'task' && !b.taskId && !b.changeId && checks[i].ok ? similarTask(data, b.title, today) : undefined)));
  const [replace, setReplace] = useState<Set<number>>(() => new Set(twins.flatMap((t, i) => (t ? [i] : []))));
  const [sel, setSel] = useState<Set<number>>(() => new Set(checks.flatMap((c, i) => (c.ok ? [i] : []))));
  const [done, setDone] = useState<{ undo: () => void; date?: string; n: number; changed: number } | null>(null);

  const nAssign = reply.blocks.filter((b, i) => (b.taskId || b.changeId || replace.has(i)) && sel.has(i)).length;
  const add = () => {
    const undo: (() => void)[] = [];
    let first: string | undefined;
    let changed = 0;
    checks.forEach((c, i) => {
      if (!c.ok || !sel.has(i)) return;
      const twin = replace.has(i) ? twins[i] : undefined;
      const item = twin ? { ...c.item, id: twin.id, createdBy: twin.createdBy } : c.item;
      const coll = c.coll as CollectionName;
      const prev = (data[coll] as { id: string }[]).find((x) => x.id === item.id);
      if (c.del) {
        remove(coll, item.id);
        changed++;
        undo.push(() => upsert(coll, item));
        return;
      }
      upsert(coll, item);
      if (prev) { changed++; undo.push(() => upsert(coll, prev)); } else undo.push(() => remove(coll, item.id));
      const d = 'date' in item ? (item as { date?: string }).date : undefined;
      if (d && (!first || d < first)) first = d;
    });
    const n = undo.length;
    const run = () => { undo.forEach((f) => f()); hideToast(); setDone(null); };
    setDone({ undo: run, date: first, n, changed });
    showToast(changed === n ? (n === 1 ? tx('Cambio aplicado') : tx('{n} cambios aplicados', { n })) : (n === 1 ? tx('Añadido a la agenda') : tx('{n} añadidos a la agenda', { n })), run);
  };

  return (
    <div className="self-start w-full flex flex-col gap-2">
      <div className="panel px-3.5 py-3 text-[15px]">
        {reply.reply}
        {reply.question && <p className="mt-2 font-semibold">{reply.question}</p>}
      </div>
      {reply.blocks.length > 0 && (
        <>
          <ul className="flex flex-col gap-2">
            {reply.blocks.map((b, i) => {
              const c = checks[i];
              const m = byId.get(b.memberId);
              const twin = twins[i];
              const isChange = !!(b.taskId || b.changeId || (twin && replace.has(i)));
              const applied = !!done && sel.has(i) && c.ok;
              return (
                <li key={i}>
                  <label className="card p-3 flex gap-3 cursor-pointer" style={{ opacity: c.ok && (!done || applied) ? 1 : 0.55, boxShadow: applied ? 'inset 0 0 0 2px var(--brand)' : undefined }}>
                    {applied ? (
                      <span className="w-6 h-6 mt-0.5 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--brand)', color: 'white' }}><Icon name="check" size={15} strokeWidth={3} /></span>
                    ) : (
                      <input type="checkbox" className="w-5 h-5 mt-1 shrink-0" disabled={!c.ok || !!done} checked={sel.has(i)}
                        onChange={() => setSel((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                    )}
                    {m && <Avatar member={m} size={30} />}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{isChange && <span className="text-[11px] font-bold rounded-full px-2 py-0.5 mr-1.5 align-middle" style={{ background: b.remove ? 'var(--conflict-bg)' : b.changeId || twin ? 'var(--sun-soft)' : 'var(--brand-soft)', color: b.remove ? 'var(--conflict)' : b.changeId || twin ? 'var(--warn)' : 'var(--brand)' }}>{b.remove && b.changeId ? tx('Quitar') : b.changeId || twin ? tx('Cambiar') : tx('Asignar')}</span>}{b.icon} {b.title}</span>
                      <span className="block text-xs muted">{S.kinds[b.kind]} · {b.changeId ? describeChange(b, data) : `${name(b.memberId)} · ${describe(b, name)}`}</span>
                      {b.reason && <span className="block text-[13px] mt-1">{b.reason}</span>}
                      {b.firstStep && <span className="block text-xs muted mt-0.5">{t('Primer paso: ')}{b.firstStep}</span>}
                      {applied && <span className="block text-xs font-semibold mt-1" style={{ color: 'var(--brand)' }}>{b.remove && b.changeId ? '✓ Quitado' : isChange ? '✓ Cambiado' : tx('✓ Añadido')}</span>}
                      {!c.ok && <span className="block text-xs conflict font-semibold mt-1">{t('No se puede añadir: ')}{c.error}</span>}
                    </span>
                  </label>
                      {twin && !done && (
                        <label className="flex items-start gap-2 mt-1 ml-8 rounded-xl p-2 text-[13px]" style={{ background: 'var(--sun-soft)' }}>
                          <input type="checkbox" className="w-4 h-4 mt-0.5 shrink-0" checked={replace.has(i)}
                            onChange={() => setReplace((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                          <span>{t('Ya tienes «')}{twin.title}»{twin.date ? ` (${shortDate(twin.date)})` : ''}. {replace.has(i) ? tx('La cambio en vez de crear otra.') : tx('Se creará otra aparte.')}</span>
                        </label>
                      )}
                </li>
              );
            })}
          </ul>
          {done ? (
            <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: 'var(--brand-soft)' }} role="status">
              <p className="font-semibold flex items-center gap-2" style={{ color: 'var(--brand)' }}>
                <Icon name="check" size={18} strokeWidth={2.6} />
                {done.changed === done.n ? (done.n === 1 ? tx('Cambio aplicado.') : tx('{n} cambios aplicados.', { n: done.n })) : (done.n === 1 ? tx('Añadido a la agenda') : tx('{n} añadidos a la agenda', { n: done.n })) + (done.changed ? ' (' + (done.changed > 1 ? tx('{n} cambiados', { n: done.changed }) : tx('1 cambiado')) + ')' : '') + '.'}
              </p>
              <div className="flex gap-2">
                {onClose && <button className="btn btn-primary flex-1 !min-h-10 text-sm" onClick={() => { onClose(); ui.goto('agenda', done.date); }}>{t('Ver en la agenda')}</button>}
                <button className="btn btn-ghost flex-1 !min-h-10 text-sm" onClick={done.undo}><Icon name="undo" size={16} /> {t('Deshacer')}</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-primary" disabled={sel.size === 0} onClick={add}>
              <Icon name={nAssign === sel.size ? 'check' : 'plus'} size={18} /> {nAssign === sel.size ? `Aplicar ${sel.size} ${sel.size === 1 ? 'cambio' : 'cambios'}` : tx('Añadir {size} a la agenda', { size: sel.size })}
            </button>
          )}
        </>
      )}
    </div>
  );
}
