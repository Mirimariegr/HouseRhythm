import { useState } from 'react';
import { supabase } from '../data/supabaseClient';
import { createHouse, useApp } from '../store';
import { loadExample } from './SettingsView';

export function Onboarding() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-1">Bienvenida a HouseRhythm</h1>
      <p className="muted mb-6">La agenda de toda la casa: personas, mascotas y quién acompaña a quién.</p>
      <label className="block font-semibold mb-1" htmlFor="hn">¿Cómo se llama vuestra casa?</label>
      <input id="hn" className="field mb-3" value={name} onChange={(e) => setName(e.target.value)} placeholder="Casa Pérez" />
      <button className="btn btn-primary w-full" disabled={busy || !name.trim()} onClick={run(() => createHouse(name.trim()))}>Crear casa</button>
      <div className="my-6 text-center text-sm muted">o</div>
      <button className="btn btn-ghost w-full" disabled={busy} onClick={run(loadExample)}>Probar con un ejemplo</button>
      <p className="text-xs muted mt-2 text-center">Una familia con dos personas, una perra y una gata.</p>
      {supabase && <SignOutLink />}
    </Shell>
  );
}

function SignOutLink() {
  const app = useApp();
  return (
    <p className="text-xs muted mt-8 text-center">
      {app.userEmail} · <button className="underline" onClick={() => void supabase!.auth.signOut()}>cerrar sesión</button>
      <br />¿Te han invitado? Abre el enlace de invitación en este móvil.
    </p>
  );
}

export function AuthView() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    setErr('');
    const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo: location.href } });
    if (error) setErr(error.message);
    else setSent(true);
  };
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-1">HouseRhythm</h1>
      <p className="muted mb-6">Entra con tu email. Te mandamos un enlace, sin contraseñas.</p>
      {sent ? (
        <div className="card p-4">📬 Revisa tu correo y abre el enlace en este mismo móvil.</div>
      ) : (
        <>
          <input type="email" className="field mb-3" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" autoComplete="email" />
          <button className="btn btn-primary w-full" disabled={!email.includes('@')} onClick={send}>Enviarme el enlace</button>
          {err && <p className="conflict text-sm mt-2">{err}</p>}
        </>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-5xl mb-4">🏡</div>
        {children}
      </div>
    </main>
  );
}
