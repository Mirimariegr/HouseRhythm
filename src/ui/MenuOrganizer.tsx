import { useEffect, useRef, useState } from 'react';
import type { HouseData, Meal } from '../core/model';
import { SLOTS, applyMenuProposals, menuContext, type ProposedMeal } from '../core/food';
import { addDays } from '../core/time';
import { dayLabel } from '../i18n';
import { supabase } from '../data/supabaseClient';
import { remove, showToast, upsert, useApp } from '../store';
import { Avatar, Sheet } from './controls';
import { Icon } from './icons';

interface MenuReply { reply: string; question: string | null; meals: ProposedMeal[] }

const IDEAS = [
  'Completa el menú de esta semana con platos sencillos',
  'Propón cenas ligeras y rápidas para esta semana',
  '¿A alguien le faltan kcal o proteína? Propón cómo cuadrarlo',
  'Cocinar una vez y comer dos días: organiza las comidas así',
];

/** El organizador propone comidas para el menú según el plan de cada persona; tú eliges cuáles añadir. */
export function MenuOrganizer({ data, open, initial, week, today, onClose }: { data: HouseData; open: boolean; initial: string; week: string; today: string; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="✨ Organizador de comidas">
      {open && <Chat data={data} initial={initial} week={week} today={today} onClose={onClose} />}
    </Sheet>
  );
}

function Chat({ data, initial, week, today, onClose }: { data: HouseData; initial: string; week: string; today: string; onClose: () => void }) {
  const mode = useApp().mode;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<MenuReply | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const sentInitial = useRef(false);

  const send = async (q: string) => {
    const message = q.trim();
    if (!message || busy) return;
    setErr('');
    setText('');
    setBusy(true);
    try {
      const context = menuContext(data, week, today);
      const { data: out, error } = await supabase!.functions.invoke('organizer', { body: { mode: 'menu', message, context, history } });
      if (error) {
        let detail = error.message;
        try { const b = await (error as { context?: Response }).context?.json(); if (b?.error) detail = b.error; } catch { /* sin detalle */ }
        throw new Error(detail);
      }
      if (out?.error) throw new Error(out.error);
      const r = out as MenuReply;
      if (!Array.isArray(r.meals)) throw new Error('El organizador no ha devuelto comidas. ¿Has vuelto a desplegar la función «organizer» con el código nuevo?');
      setRes(r);
      setPick(new Set(r.meals.map((_, i) => i)));
      setHistory((h) => [...h, { role: 'user' as const, content: message }, { role: 'assistant' as const, content: JSON.stringify(r) }].slice(-8));
    } catch (e) {
      setErr((e as Error).message || 'No he podido hablar con el organizador.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (initial && !sentInitial.current && mode === 'supabase') { sentInitial.current = true; void send(initial); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (mode !== 'supabase') {
    return <p className="panel p-4 text-sm">El organizador habla con Claude desde el servidor de la casa: funciona en la app con cuentas, no en esta versión de prueba. Los avisos de kcal del menú sí funcionan.</p>;
  }

  const apply = () => {
    if (!res) return;
    const chosen = res.meals.filter((_, i) => pick.has(i));
    const before = new Map((data.meals ?? []).map((m) => [m.id, m]));
    const changed = applyMenuProposals(data, chosen);
    changed.forEach((m) => upsert<Meal>('meals', m));
    showToast(`${chosen.length} ${chosen.length === 1 ? 'cosa añadida' : 'cosas añadidas'} al menú`, () => {
      changed.forEach((m) => { const old = before.get(m.id); if (old) upsert<Meal>('meals', old); else remove('meals', m.id); });
    });
    onClose();
  };
  const slot = (id: string) => SLOTS.find((s) => s.id === id);
  const byDay = res ? [...new Set(res.meals.map((m) => m.date))].sort() : [];

  return (
    <div className="flex flex-col gap-3">
      {!res && !busy && (
        <>
          <p className="text-sm muted">Mira el plan de cada persona y lo que ya hay en el menú de la semana del {dayLabel(week)} al {dayLabel(addDays(week, 6))}. Te propone comidas y tú eliges cuáles añadir.</p>
          <div className="flex flex-col gap-2">
            {IDEAS.map((i) => <button key={i} className="panel px-3 py-2.5 text-left text-sm" onClick={() => send(i)}>{i}</button>)}
          </div>
        </>
      )}
      {busy && <p className="panel p-4 text-sm text-center">Pensando el menú… (puede tardar un poco)</p>}
      {err && <p className="text-sm conflict font-semibold">{err}</p>}
      {res && !busy && (
        <>
          <div className="rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[15px]" style={{ background: 'var(--brand-soft)' }}>{res.reply}{res.question && <p className="font-semibold mt-1">{res.question}</p>}</div>
          {byDay.map((d) => (
            <section key={d}>
              <h4 className="font-bold capitalize text-sm mb-1">{dayLabel(d)}</h4>
              <ul className="flex flex-col gap-1.5">
                {res.meals.map((m, i) => m.date !== d ? null : (
                  <li key={i}>
                    <button className="card w-full p-2.5 text-left flex items-start gap-3" aria-pressed={pick.has(i)}
                      onClick={() => setPick((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}>
                      <span className="w-6 h-6 mt-0.5 rounded-md border-2 shrink-0 flex items-center justify-center" style={{ borderColor: pick.has(i) ? 'var(--brand)' : 'var(--line)', background: pick.has(i) ? 'var(--brand)' : 'transparent', color: 'var(--on-brand)' }}>{pick.has(i) && <Icon name="check" size={14} strokeWidth={2.6} />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs muted">{slot(m.slot)?.icon} {slot(m.slot)?.label}</span>
                        <span className="block font-semibold">{m.icon} {m.name} <span className="text-xs muted font-normal">{String(m.amount).replace('.', ',')} {m.unit} · {m.kcal} kcal</span></span>
                        <span className="block text-xs muted mt-0.5">{m.reason}</span>
                      </span>
                      <span className="flex -space-x-1.5 shrink-0">{m.memberIds.map((id) => <Avatar key={id} member={data.members.find((x) => x.id === id)} size={18} />)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {res.meals.length > 0 && <button className="btn btn-primary" disabled={!pick.size} onClick={apply}>Añadir {pick.size} al menú</button>}
        </>
      )}
      <div className="flex gap-2 items-end">
        <textarea className="field min-h-12 max-h-32" rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={res ? 'Pídele cambios: «sin pescado el jueves»…' : 'O escríbelo con tus palabras'} aria-label="Mensaje para el organizador de comidas" />
        <button className="btn btn-primary !px-4" disabled={!text.trim() || busy} onClick={() => send(text)} aria-label="Enviar"><Icon name="right" size={18} /></button>
      </div>
    </div>
  );
}
