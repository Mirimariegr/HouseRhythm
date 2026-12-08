import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MicButton } from './Voice';
import { awaitingAccount } from '../core/pending';
import type { HouseData, WeekPlan } from '../core/model';
import { describeChange, proposalToItem, type OrganizerReply, type ProposedBlock } from '../core/proposal';
import { computeInsights } from '../core/insights';
import { addDays, fmt } from '../core/time';
import { S, shortDate } from '../i18n';
import { supabase } from '../data/supabaseClient';
import { upsert } from '../store';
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
  'Revisa cómo va y propón ajustes de horario',
  'Toca asignar las tareas pendientes',
  'Organízame mañana con huecos para descansar',
  'Añade 6 horas de trabajo esta semana en bloques cortos',
  'Sansa tiene veterinario el viernes a las 10, va Cristian',
  'Cocinar dos veces esta semana, una hora cada vez',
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
    not_placed: plan.unplacedTasks.map((u) => `${u.task.title}: faltan ${u.remainingMin} min`),
  };
}

function describe(p: ProposedBlock, name: (id?: string | null) => string | undefined): string {
  const who = p.withId && p.withId !== 'auto' ? ` · con ${name(p.withId)}` : p.withId === 'auto' ? ' · con quien esté libre' : '';
  if (p.changeId) return `para ${name(p.memberId)}`;
  if (p.taskId) return `para ${name(p.memberId)} · ${p.date ? shortDate(p.date) : 'esta semana'}${p.start && p.end ? ` · ${p.start}–${p.end}` : ''}`;
  if (p.kind === 'task') return `${p.durationMin ?? '?'} min · ${p.date ? shortDate(p.date) : 'esta semana'}${who}`;
  if (p.kind === 'routine') {
    const days = p.weekdays.length === 0 || p.weekdays.length === 7 ? 'todos los días' : [1, 2, 3, 4, 5, 6, 0].filter((d) => p.weekdays.includes(d)).map((d) => S.weekdaysShort[d]).join(' ');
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
    <Sheet open={open} onClose={onClose} title={onManual ? 'Añadir' : 'Organizador'} wide>
      {open && onManual && (
        <div className="flex gap-2 mb-3">
          <button className="btn btn-ghost flex-1 !min-h-10 text-sm" onClick={onManual}><Icon name="edit" size={16} /> Añadirlo yo</button>
          <button className="btn btn-ghost flex-1 !min-h-10 text-sm" onClick={() => { onClose(); ui.openAbsence(); }}>✈️ Marcar ausencia</button>
        </div>
      )}
      {open && <Organizer data={data} plan={plan} today={today} nowMin={nowMin} meId={meId} initial={initial} initialLabel={initialLabel} />}
    </Sheet>
  );
}

export function Organizer({ data, plan, today, nowMin, meId, initial, initialLabel, stage }: { data: HouseData; plan: WeekPlan; today: string; nowMin: number; meId: string | null; initial?: string; initialLabel?: string; stage?: OrganizerStage }) {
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
        <p className="font-semibold mb-1">Disponible con cuentas</p>
        <p className="text-sm muted">El organizador habla con Claude desde el servidor de la casa, así que funciona en la app conectada a Supabase, no en esta versión de prueba.</p>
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
    setMsgs((x) => [...x, { role: 'user', text: label ?? message, sent }]);
    setBusy(true);
    try {
      const { data: res, error } = await supabase!.functions.invoke('organizer', { body: { message: sent, context, history } });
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
      setErr((e as Error).message || 'No he podido hablar con el organizador.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {msgs.length === 0 && stage?.intro}
      {msgs.length === 0 && !stage && (
        <div>
          <p className="muted mb-3">Cuéntame qué hay que organizar y te propongo bloques para la agenda. Tú eliges cuáles añadir: yo no puedo borrar ni cambiar nada.</p>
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
          <Answer key={k} reply={m.reply!} data={data} today={today} meId={meId} name={name} byId={byId} />
        ),
      )}

      {busy && (
        <div className="self-start panel px-3.5 py-2.5 text-sm muted flex items-center gap-2">
          <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--brand)' }} /> Mirando vuestra semana…
        </div>
      )}
      {err && <p className="conflict text-sm font-semibold">{err}</p>}
      <div ref={endRef} />

      <div className="sticky bottom-0 pt-2 flex gap-2" style={{ background: 'var(--bg)' }}>
        <textarea id="organizer-input" className="field min-h-12 max-h-32" rows={1} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text); } }}
          placeholder={stage?.placeholder ?? 'Ej.: el jueves tengo reunión de 10 a 11'} />
        <MicButton value={text} onText={setText} onError={setErr} />
        <button className="btn btn-primary !px-3.5" disabled={busy || !text.trim()} onClick={() => send(text)} aria-label="Enviar"><Icon name="right" size={20} /></button>
      </div>
    </div>
  );
}

function Answer({ reply, data, today, meId, name, byId }: {
  reply: OrganizerReply; data: HouseData; today: string; meId: string | null;
  name: (id?: string | null) => string | undefined; byId: Map<string, import('../core/model').Member>;
}) {
  const checks = useMemo(() => reply.blocks.map((b) => proposalToItem(b, data, today, meId ?? undefined)), [reply, data, today, meId]);
  const [sel, setSel] = useState<Set<number>>(() => new Set(checks.flatMap((c, i) => (c.ok ? [i] : []))));
  const [added, setAdded] = useState(false);

  const nAssign = reply.blocks.filter((b, i) => (b.taskId || b.changeId) && sel.has(i)).length;
  const add = () => {
    checks.forEach((c, i) => {
      if (c.ok && sel.has(i)) upsert(c.coll, c.item);
    });
    setAdded(true);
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
              return (
                <li key={i}>
                  <label className="card p-3 flex gap-3 cursor-pointer" style={{ opacity: c.ok ? 1 : 0.55 }}>
                    <input type="checkbox" className="w-5 h-5 mt-1 shrink-0" disabled={!c.ok || added} checked={sel.has(i)}
                      onChange={() => setSel((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                    {m && <Avatar member={m} size={30} />}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{(b.taskId || b.changeId) && <span className="text-[11px] font-bold rounded-full px-2 py-0.5 mr-1.5 align-middle" style={{ background: b.changeId ? 'var(--sun-soft)' : 'var(--brand-soft)', color: b.changeId ? 'var(--warn)' : 'var(--brand)' }}>{b.changeId ? 'Cambiar' : 'Asignar'}</span>}{b.icon} {b.title}</span>
                      <span className="block text-xs muted">{S.kinds[b.kind]} · {b.changeId ? describeChange(b, data) : `${name(b.memberId)} · ${describe(b, name)}`}</span>
                      {b.reason && <span className="block text-[13px] mt-1">{b.reason}</span>}
                      {b.firstStep && <span className="block text-xs muted mt-0.5">Primer paso: {b.firstStep}</span>}
                      {!c.ok && <span className="block text-xs conflict font-semibold mt-1">No se puede añadir: {c.error}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {added ? (
            <p className="text-sm font-semibold" style={{ color: 'var(--brand)' }}>Añadido a la agenda. Puedes revisarlo o cambiarlo tocando cada bloque.</p>
          ) : (
            <button className="btn btn-primary" disabled={sel.size === 0} onClick={add}>
              <Icon name="plus" size={18} /> {nAssign === sel.size ? `Aplicar ${sel.size} ${sel.size === 1 ? 'cambio' : 'cambios'}` : `Añadir ${sel.size} a la agenda`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
