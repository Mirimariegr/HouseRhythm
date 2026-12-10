import { useEffect, useState } from 'react';
import type { HouseData, Member } from '../core/model';
import { DEFAULT_REMINDER_MIN } from '../core/reminders';
import { currentSubscription, diagnosePush, explainTest, disablePush, enablePush, type PushCheck, needsInstallIOS, pushSupported, sendTest, serverKey } from '../data/push';
import { upsert, useApp } from '../store';
import { Toggle } from './controls';

/** ¿Este móvil tiene los avisos activados? */
export function usePushOn(): [boolean | null, () => void] {
  const [on, setOn] = useState<boolean | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => { void currentSubscription().then((s) => setOn(!!s)).catch(() => setOn(false)); }, [n]);
  return [on, () => setN((x) => x + 1)];
}

/** Ajustes → Avisos: activarlos en este móvil, cuánto antes y el aviso del domingo. */
export function AvisosCard({ data, me }: { data: HouseData; me?: Member }) {
  const [on, refresh] = usePushOn();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [checks, setChecks] = useState<PushCheck[] | null>(null);
  const userId = useApp().userId;
  if (!pushSupported()) {
    return (
      <section className="card p-4">
        <h2 className="text-lg font-bold mb-1">🔔 Avisos</h2>
        <p className="text-sm muted">Este navegador no admite avisos. Prueba en Chrome o Edge, o en iPhone con la app añadida a la pantalla de inicio.</p>
      </section>
    );
  }
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true); setErr(''); setMsg('');
    try { await f(); setMsg(ok); refresh(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const min = me?.reminderMin ?? DEFAULT_REMINDER_MIN;
  const setMember = (p: Partial<Member>) => me && upsert<Member>('members', { ...me, ...p });
  // Los avisos se preparan para las fichas unidas a una cuenta: si la mía no lo está, la uno.
  const canLink = !!me && !me.userId && !!userId && !data.members.some((m) => m.userId === userId);
  const linkMe = () => { if (canLink) setMember({ userId }); };
  const check = () => run(async () => { if (me) setChecks(await diagnosePush(data.household.id, me.id, !!me.userId)); }, '');

  return (
    <section className="card p-4">
      <h2 className="text-lg font-bold mb-1">🔔 Avisos en el móvil</h2>
      <p className="text-sm muted mb-3">Un aviso unos minutos antes de cada cosa que te toca, y el domingo para organizar la semana. Llegan aunque la app esté cerrada.</p>
      {!me ? (
        <p className="text-sm muted">Elige quién eres para activar tus avisos.</p>
      ) : (
        <>
          {needsInstallIOS() && (
            <p className="text-sm rounded-xl p-3 mb-3 warn-bg">En iPhone, primero añade la app a la pantalla de inicio (botón Compartir → «Añadir a pantalla de inicio») y ábrela desde ese icono.</p>
          )}
          {on ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold" style={{ color: 'var(--brand)' }}>✓ Activados en este móvil para {me.name}.</p>
              <div className="flex gap-2">
                <button className="btn btn-ghost flex-1 !min-h-10 text-sm" disabled={busy} onClick={() => run(async () => { const r = await sendTest(); const why = explainTest(r); if (why) throw new Error(why); }, 'Enviado: el servicio de avisos del móvil lo ha aceptado. Debería llegarte en unos segundos. Si no aparece, mira que el móvil no esté en «No molestar» o «Concentración».')}>Enviar uno de prueba</button>
                <button className="btn btn-ghost flex-1 !min-h-10 text-sm" disabled={busy} onClick={() => run(disablePush, 'Avisos desactivados en este móvil.')}>Desactivar</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-primary w-full" disabled={busy || on === null} onClick={() => run(async () => { linkMe(); await enablePush(data.household.id, me.id); }, 'Listo. Te avisaré antes de cada cosa.')}>Activar avisos en este móvil</button>
          )}
          <div className="mt-4">
            <div className="text-xs font-semibold mb-1.5">¿Cuánto antes?</div>
            <div className="flex gap-1.5 flex-wrap">
              {[0, 5, 10, 15].map((m) => (
                <button key={m} className="chip text-sm !min-h-8" aria-pressed={min === m} onClick={() => setMember({ reminderMin: m })}>{m === 0 ? 'Sin avisos de bloques' : `${m} min`}</button>
              ))}
            </div>
          </div>
          <div className="mt-3">
            <Toggle checked={!!me.askAfter} onChange={(v) => setMember({ askAfter: v })} label="Al terminar: «¿Cómo ha ido?»"
              hint="Un aviso al acabar cada cosa para apuntar si la hiciste. Al tocarlo se abre la app con la pregunta." />
          </div>
          {me.canCare && (
            <div className="mt-3">
              <Toggle checked={me.weeklyReminder !== false} onChange={(v) => setMember({ weeklyReminder: v })} label="Domingo: organizar la semana"
                hint="A la hora de tu plan «Organizar la semana» o, si no lo tienes, el domingo a las 17:00. Abre directamente el organizador." />
            </div>
          )}
          <button className="btn btn-ghost w-full !min-h-10 text-sm mt-3" disabled={busy} onClick={check}>🔍 ¿No te llegan? Comprobar</button>
          {checks && (
            <ul className="mt-2 flex flex-col gap-2 text-sm">
              {checks.map((c, i) => (
                <li key={i} className="flex gap-2">
                  <span>{c.ok ? '✅' : '⚠️'}</span>
                  <span>{c.text}{c.fix && <span className="block muted text-xs mt-0.5">{c.fix}</span>}</span>
                </li>
              ))}
              {checks.every((c) => c.ok) && <li className="text-xs muted">Todo parece bien. Si aun así no llegan: en Android, quita el ahorro de batería para el navegador; en iPhone, abre la app desde el icono de la pantalla de inicio y revisa que «Concentración» no silencie los avisos.</li>}
            </ul>
          )}
          {canLink && <button className="btn btn-ghost w-full !min-h-10 text-sm mt-2" onClick={linkMe}>Unir mi ficha a mi cuenta</button>}
          {msg && <p className="text-sm font-semibold mt-2" style={{ color: 'var(--brand)' }}>{msg}</p>}
          {err && <p className="text-sm conflict font-semibold mt-2">{err}</p>}
          <p className="text-xs muted mt-3">Cada persona los activa en su propio móvil, con su cuenta. Solo llegan a quien tiene cuenta.</p>
        </>
      )}
      <ServerSetup />
    </section>
  );
}

/** Puesta en marcha (una vez) en Supabase: el SQL y la función «push». Las claves se crean solas. */
function ServerSetup() {
  const [state, setState] = useState<'checking' | 'ok' | 'no-function' | 'no-keys'>('checking');
  useEffect(() => { void serverKey().then((k) => setState(k === 'no-function' ? 'no-function' : k ? 'ok' : 'no-keys')); }, []);
  if (state === 'checking' || state === 'ok') return null;
  return (
    <div className="mt-4 rounded-xl p-3 warn-bg">
      <p className="text-sm font-semibold">Los avisos aún no están listos en el servidor.</p>
      <p className="text-sm mt-1">No tienes que hacer nada: lo prepara una sola vez quien gestiona la app, y después funcionan para toda la familia.</p>
      <details className="mt-2">
        <summary className="text-xs muted cursor-pointer">Para quien gestiona la app</summary>
        {state === 'no-function' ? (
          <ol className="text-sm mt-2 flex flex-col gap-2 list-decimal pl-5">
            <li>En Supabase → <b>SQL Editor</b>, ejecuta <span className="mono">supabase/migrations/0006_avisos.sql</span>.</li>
            <li>En <b>Edge Functions → Deploy a new function → Via Editor</b>, llámala <span className="mono">push</span>, pega <span className="mono">supabase/functions/push/index.ts</span> y <b>desactiva «Verify JWT»</b>.</li>
            <li>Recarga esta página. Las claves de los avisos se crean solas.</li>
          </ol>
        ) : (
          <p className="text-sm mt-2">La función «push» está, pero no ha podido preparar las claves. Vuelve a desplegarla con el código más reciente y recarga.</p>
        )}
      </details>
    </div>
  );
}
