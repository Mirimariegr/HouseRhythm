import { useEffect, useState } from 'react';
import type { HouseData, Member } from '../core/model';
import { DEFAULT_REMINDER_MIN } from '../core/reminders';
import { currentSubscription, disablePush, enablePush, generateVapid, needsInstallIOS, pushSupported, sendTest, serverKey } from '../data/push';
import { upsert } from '../store';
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
                <button className="btn btn-ghost flex-1 !min-h-10 text-sm" disabled={busy} onClick={() => run(async () => { const n = await sendTest(); if (!n) throw new Error('No ha llegado a ningún móvil. Desactiva y vuelve a activar.'); }, 'Enviado. Debería llegarte en unos segundos.')}>Enviar uno de prueba</button>
                <button className="btn btn-ghost flex-1 !min-h-10 text-sm" disabled={busy} onClick={() => run(disablePush, 'Avisos desactivados en este móvil.')}>Desactivar</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-primary w-full" disabled={busy || on === null} onClick={() => run(() => enablePush(data.household.id, me.id), 'Listo. Te avisaré antes de cada cosa.')}>Activar avisos en este móvil</button>
          )}
          <div className="mt-4">
            <div className="text-xs font-semibold mb-1.5">¿Cuánto antes?</div>
            <div className="flex gap-1.5 flex-wrap">
              {[0, 5, 10, 15].map((m) => (
                <button key={m} className="chip text-sm !min-h-8" aria-pressed={min === m} onClick={() => setMember({ reminderMin: m })}>{m === 0 ? 'Sin avisos de bloques' : `${m} min`}</button>
              ))}
            </div>
          </div>
          {me.canCare && (
            <div className="mt-3">
              <Toggle checked={me.weeklyReminder !== false} onChange={(v) => setMember({ weeklyReminder: v })} label="Domingo: organizar la semana"
                hint="A la hora de tu plan «Organizar la semana» o, si no lo tienes, el domingo a las 17:00. Abre directamente el organizador." />
            </div>
          )}
          {msg && <p className="text-sm font-semibold mt-2" style={{ color: 'var(--brand)' }}>{msg}</p>}
          {err && <p className="text-sm conflict font-semibold mt-2">{err}</p>}
          <p className="text-xs muted mt-3">Cada persona los activa en su propio móvil, con su cuenta. Solo llegan a quien tiene cuenta.</p>
        </>
      )}
      <ServerSetup />
    </section>
  );
}

/** Puesta en marcha (una vez) en Supabase: SQL, función «push» y claves. */
function ServerSetup() {
  const [state, setState] = useState<'checking' | 'ok' | 'no-function' | 'no-keys'>('checking');
  const [keys, setKeys] = useState<{ publicKey: string; privateKey: string } | null>(null);
  const [copied, setCopied] = useState('');
  useEffect(() => { void serverKey().then((k) => setState(k === 'no-function' ? 'no-function' : k ? 'ok' : 'no-keys')); }, []);
  if (state === 'checking' || state === 'ok') return null;
  const copy = (t: string, what: string) => { void navigator.clipboard?.writeText(t); setCopied(what); setTimeout(() => setCopied(''), 2000); };
  return (
    <details className="mt-4 rounded-xl p-3 warn-bg" open>
      <summary className="font-semibold cursor-pointer">Configurar avisos (una sola vez, en Supabase)</summary>
      <ol className="text-sm mt-2 flex flex-col gap-2 list-decimal pl-5">
        {state === 'no-function' && (
          <>
            <li>En Supabase → <b>SQL Editor</b>, ejecuta <span className="mono">supabase/migrations/0006_avisos.sql</span>.</li>
            <li>En <b>Edge Functions → Deploy a new function → Via Editor</b>, llámala <span className="mono">push</span>, pega <span className="mono">supabase/functions/push/index.ts</span> y <b>desactiva «Verify JWT»</b>.</li>
          </>
        )}
        <li>
          Genera las claves de avisos y pégalas en <b>Edge Functions → Secrets</b>, con estos nombres:
          {!keys ? (
            <button className="btn btn-ghost w-full mt-2 !min-h-10 text-sm" onClick={() => void generateVapid().then(setKeys)}>Generar claves</button>
          ) : (
            <div className="flex flex-col gap-2 mt-2">
              {([['VAPID_PUBLIC_KEY', keys.publicKey], ['VAPID_PRIVATE_KEY', keys.privateKey]] as const).map(([k, v]) => (
                <div key={k} className="card p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-xs font-bold">{k}</span>
                    <button className="text-xs underline" onClick={() => copy(v, k)}>{copied === k ? 'Copiada' : 'Copiar'}</button>
                  </div>
                  <div className="mono text-[11px] break-all muted">{v}</div>
                </div>
              ))}
              <p className="text-xs">La privada solo se ve aquí: no la pegues en ningún chat ni en GitHub, solo en los Secrets de Supabase.</p>
            </div>
          )}
        </li>
        <li>Recarga esta página y pulsa «Activar avisos en este móvil».</li>
      </ol>
    </details>
  );
}
