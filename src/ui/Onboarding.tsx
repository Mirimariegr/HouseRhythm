import { useState } from 'react';
import { t } from '../i18n';
import type { HouseData, Member } from '../core/model';
import { supabase } from '../data/supabaseClient';
import { claimMember, createHouse, sendMagicLink, sendResetLink, setPassword, signInWithPassword, signUp, useApp } from '../store';
import { Avatar } from './controls';
import { MemberFields, newMemberDraft, type MemberDraft } from './FamilyView';
import { loadExample } from './SettingsView';
import { SimLogin } from './AccountTour';
import { Logo } from './icons';
import { markSetup } from './SetupGuide';
import { LangPicker } from './LangPicker';

type Step = 'welcome' | 'email' | 'me' | 'house' | 'others';

/** Alta de familia en 3 pasos: tú → la familia → a quién cuidas. */
export function Onboarding() {
  const [step, setStep] = useState<Step>('welcome');
  const [me, setMeDraft] = useState<MemberDraft>(() => newMemberDraft('person', 0));
  const [houseName, setHouseName] = useState('');
  const [others, setOthers] = useState<MemberDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (step === 'welcome') {
    return (
      <Shell>
        <div className="flex items-center gap-2.5 mb-8">
          <Logo size={36} />
          <span className="display text-lg font-bold">{t('HouseRhythm')}</span>
        </div>
        <div className="mb-6"><LangPicker compact /></div>
        <RhythmPreview />
        <h1 className="text-[2.1rem] font-bold leading-[1.1] mt-8 mb-2">{t('La casa, a su ritmo.')}</h1>
        <p className="muted text-[16px] mb-8">{t('Trabajo, paseos, citas y la compra de toda la familia en una sola agenda. Y quién se encarga de cada cosa.')}</p>
        <button className="btn btn-primary w-full" onClick={() => setStep(supabase ? 'me' : 'email')}>{t('Crear mi familia')}</button>
        <button className="btn btn-ghost w-full mt-3" disabled={busy} onClick={run(loadExample)}>{t('Probar con un ejemplo')}</button>
        <p className="text-xs muted mt-2 text-center">{t('Una familia con dos personas, una perra y una gata.')}</p>
        {supabase && <SignOutLink />}
        {err && <p className="conflict text-sm mt-3">{err}</p>}
      </Shell>
    );
  }

  if (step === 'email') {
    return (
      <Shell>
        <SimLogin title={t('Crea tu cuenta')} subtitle="Primero entras con tu email. Después creas tu perfil y tu familia." onDone={() => setStep('me')} />
        <button className="btn btn-ghost w-full mt-4" onClick={() => setStep('welcome')}>{t('Atrás')}</button>
      </Shell>
    );
  }

  return (
    <Shell>
      <Steps step={step} />
      {step === 'me' && (
        <>
          <h1 className="text-xl font-bold mb-1">{t('Primero, tú')}</h1>
          <p className="muted text-sm mb-4">{t('Así te verá el resto de la familia.')}</p>
          <MemberFields m={me} set={(p) => setMeDraft((x) => ({ ...x, ...p }))} fixedRole />
          <button className="btn btn-primary w-full mt-2" disabled={!me.name.trim()} onClick={() => setStep('house')}>{t('Seguir')}</button>
        </>
      )}
      {step === 'house' && (
        <>
          <h1 className="text-xl font-bold mb-1">{t('¿Cómo se llama tu familia?')}</h1>
          <p className="muted text-sm mb-4">{t('Es el nombre que verán las personas que invites.')}</p>
          <input id="house-name" className="field mb-4" value={houseName} onChange={(e) => setHouseName(e.target.value)} placeholder={t('Casa de {name}', { name: me.name })} />
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={() => setStep('me')}>{t('Atrás')}</button>
            <button className="btn btn-primary flex-1" onClick={() => { if (!houseName.trim()) setHouseName(t('Casa de {name}', { name: me.name })); setStep('others'); }}>{t('Seguir')}</button>
          </div>
        </>
      )}
      {step === 'others' && (
        <>
          <h1 className="text-xl font-bold mb-1">{t('¿Quién más vive contigo?')}</h1>
          <p className="muted text-sm mb-4">{t('Mascotas, peques o adultos. A los adultos podrás invitarles después para que usen la app con su cuenta.')}</p>
          <QuickAdd onAdd={(m) => setOthers((o) => [...o, m])} index={others.length + 1} />
          <ul className="flex flex-col gap-2 my-4">
            {[me, ...others].map((m, i) => (
              <li key={m.id} className="card p-2 flex items-center gap-3">
                <Avatar member={m as Member} size={36} />
                <span className="flex-1 font-semibold">{m.name}{i === 0 && <span className="muted text-xs"> (tú)</span>}</span>
                <span className="text-xs muted">{m.kind === 'pet' ? t('Mascota') : m.canCare ? t('Adulto') : t('Niño/a')}</span>
                {i > 0 && <button className="btn btn-ghost !min-h-8 !px-2" aria-label={`Quitar a ${m.name}`} onClick={() => setOthers((o) => o.filter((x) => x.id !== m.id))}>✕</button>}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={() => setStep('house')}>{t('Atrás')}</button>
            <button className="btn btn-primary flex-1" disabled={busy} onClick={run(() => markSetup('pending') ?? createHouse({ name: houseName.trim() || t('Casa de {name}', { name: me.name }), me: { ...me, name: me.name.trim() }, others }))}>
              {busy ? t('Creando…') : t('Crear familia')}
            </button>
          </div>
          {err && <p className="conflict text-sm mt-3">{err}</p>}
        </>
      )}
    </Shell>
  );
}

function Steps({ step }: { step: Step }) {
  const order: Step[] = ['me', 'house', 'others'];
  const i = order.indexOf(step);
  return (
    <div className="flex gap-1.5 mb-5" aria-label={`Paso ${i + 1} de 3`}>
      {order.map((s, k) => (
        <span key={s} className="h-1.5 flex-1 rounded-full" style={{ background: k <= i ? 'var(--color-brand)' : 'var(--line)' }} />
      ))}
    </div>
  );
}

const QUICK = [
  { role: 'pet', label: '🐾 Mascota' },
  { role: 'child', label: t('🧒 Niño/a') },
  { role: 'adult', label: '🧑 Adulto' },
] as const;

function QuickAdd({ onAdd, index }: { onAdd: (m: MemberDraft) => void; index: number }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<'pet' | 'child' | 'adult'>('pet');
  const add = () => {
    if (!name.trim()) return;
    const kind = role === 'pet' ? 'pet' : 'person';
    onAdd(newMemberDraft(kind, index, {
      name: name.trim(), canCare: role === 'adult', isPriority: role === 'pet',
      avatar: role === 'pet' ? '🐶' : role === 'child' ? '🧒' : '🧑',
    }));
    setName('');
  };
  return (
    <div className="card p-3">
      <div className="flex gap-1.5 mb-2">
        {QUICK.map((q) => (
          <button key={q.role} type="button" className="chip flex-1 justify-center !px-1 text-sm" aria-pressed={role === q.role} onClick={() => setRole(q.role)}>{q.label}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <input id="quick-name" className="field" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={role === 'pet' ? 'Sansa' : t('Nombre')} />
        <button className="btn btn-primary" onClick={add} disabled={!name.trim()}>{t('Añadir')}</button>
      </div>
      <p className="text-xs muted mt-2">{t('Después podrás cambiar su foto, color y rutinas.')}</p>
    </div>
  );
}

/** Al entrar por invitación: elegir tu perfil ya creado o crear uno nuevo. */
export function ClaimView({ data }: { data: HouseData }) {
  const free = data.members.filter((m) => m.kind === 'person' && !m.userId);
  const [creating, setCreating] = useState(free.length === 0);
  const [me, setMeDraft] = useState<MemberDraft>(() => newMemberDraft('person', data.members.length));
  return (
    <Shell>
      <div className="mb-4"><Logo size={44} /></div>
      <h1 className="text-xl font-bold mb-1">{t('Te has unido a ')}{data.household.name}</h1>
      {!creating ? (
        <>
          <p className="muted text-sm mb-4">{t('¿Quién eres?')}</p>
          <div className="flex flex-col gap-2">
            {free.map((m) => (
              <button key={m.id} className="btn btn-ghost flex items-center gap-3 !justify-start" onClick={() => claimMember(m)}>
                <Avatar member={m} size={36} /> {t('Soy ')}{m.name}
              </button>
            ))}
            <button className="btn btn-ghost" onClick={() => setCreating(true)}>{t('No estoy en la lista')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted text-sm mb-4">{t('Crea tu perfil para la familia.')}</p>
          <MemberFields m={me} set={(p) => setMeDraft((x) => ({ ...x, ...p }))} fixedRole />
          <button className="btn btn-primary w-full" disabled={!me.name.trim()} onClick={() => claimMember({ ...me, householdId: data.household.id, order: data.members.length, name: me.name.trim() } as Member)}>{t('Entrar')}</button>
        </>
      )}
    </Shell>
  );
}

function SignOutLink() {
  const app = useApp();
  return (
    <p className="text-xs muted mt-8 text-center">
      {app.userEmail} · <button className="underline" onClick={() => void supabase!.auth.signOut()}>{t('cerrar sesión')}</button>
      <br />{t('¿Te han invitado? Abre el enlace de invitación en este móvil.')}
    </p>
  );
}

type AuthMode = 'login' | 'signup' | 'forgot' | 'magic';

/** Entrar con email y contraseña (o crear cuenta, recuperar contraseña o pedir un enlace). */
export function AuthView() {
  const invited = new URLSearchParams(location.search).has('invite');
  const [mode, setMode] = useState<AuthMode>(invited ? 'signup' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState('');
  const go = async (fn: () => Promise<unknown>) => {
    setErr('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const emailOk = /.+@.+\..+/.test(email.trim());
  const pwOk = password.length >= 6;
  const titles: Record<AuthMode, string> = {
    login: invited ? t('Te han invitado a una familia') : t('Entra en HouseRhythm'),
    signup: invited ? t('Crea tu cuenta para unirte') : t('Crea tu cuenta'),
    forgot: t('Recuperar la contraseña'),
    magic: t('Entrar con un enlace'),
  };

  if (sent) {
    return (
      <Shell>
        <div className="mb-4"><Logo size={44} /></div>
        <h1 className="text-2xl font-bold mb-2">{t('Revisa tu correo')}</h1>
        <p className="muted mb-6">{sent}</p>
        <p className="text-sm muted mb-4">{t('Si no lo ves en un par de minutos, mira en spam.')}</p>
        <button className="btn btn-ghost w-full" onClick={() => { setSent(''); setMode('login'); }}>{t('Volver')}</button>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="mb-4 flex items-center justify-between gap-2"><Logo size={44} /><LangPicker compact /></div>
      <h1 className="text-2xl font-bold mb-1">{titles[mode]}</h1>
      <p className="muted mb-6">
        {mode === 'login' && t('Con tu email y tu contraseña.')}
        {mode === 'signup' && t('Solo necesitas un email y una contraseña de al menos 6 caracteres.')}
        {mode === 'forgot' && t('Te mandamos un enlace para que pongas una contraseña nueva.')}
        {mode === 'magic' && t('Te mandamos un enlace: lo abres y entras. Después te pediremos crear una contraseña.')}
      </p>
      <form className="flex flex-col gap-3" onSubmit={(e) => {
        e.preventDefault();
        if (mode === 'login') void go(() => signInWithPassword(email.trim(), password));
        if (mode === 'signup') void go(async () => { if (await signUp(email.trim(), password)) setSent(`Te hemos enviado un correo a ${email.trim()} para confirmar la cuenta. Ábrelo en este móvil y entrarás directamente.`); });
        if (mode === 'forgot') void go(async () => { await sendResetLink(email.trim()); setSent(`Te hemos enviado un enlace a ${email.trim()} para poner una contraseña nueva.`); });
        if (mode === 'magic') void go(async () => { await sendMagicLink(email.trim()); setSent(`Te hemos enviado un enlace a ${email.trim()}. Ábrelo en este móvil.`); });
      }}>
        <label className="text-sm font-semibold">{t('Email')}
          <input id="email" type="email" className="field mt-1" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('tu@email.com')} autoComplete="email" inputMode="email" autoCapitalize="none" />
        </label>
        {(mode === 'login' || mode === 'signup') && (
          <label className="text-sm font-semibold">{t('Contraseña')}
            <span className="relative block mt-1">
              <input id="password" type={show ? 'text' : 'password'} className="field pr-20" value={password} onChange={(e) => setPw(e.target.value)}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder={mode === 'signup' ? t('Mínimo 6 caracteres') : ''} />
              <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-sm font-semibold px-2 py-1" style={{ color: 'var(--brand)' }} onClick={() => setShow(!show)}>{show ? t('Ocultar') : t('Ver')}</button>
            </span>
          </label>
        )}
        {err && <p className="conflict text-sm font-semibold">{err}</p>}
        <button type="submit" className="btn btn-primary w-full mt-1" disabled={busy || !emailOk || ((mode === 'login' || mode === 'signup') && !pwOk)}>
          {busy ? t('Un momento…') : mode === 'login' ? t('Entrar') : mode === 'signup' ? t('Crear cuenta') : t('Enviarme el enlace')}
        </button>
      </form>
      <div className="flex flex-col items-center gap-2 mt-6 text-sm">
        {mode === 'login' && (
          <>
            <button className="underline" onClick={() => setMode('forgot')}>{t('He olvidado la contraseña')}</button>
            <button className="underline" onClick={() => setMode('signup')}>{t('No tengo cuenta: crear una')}</button>
            <button className="underline muted" onClick={() => setMode('magic')}>{t('Aún no tengo contraseña: entrar con un enlace')}</button>
          </>
        )}
        {mode !== 'login' && <button className="underline" onClick={() => setMode('login')}>{t('Ya tengo cuenta: entrar')}</button>}
      </div>
    </Shell>
  );
}

/** Crear (o cambiar) la contraseña. Aparece a quien entró sin ella o desde el enlace de recuperación. */
export function SetPasswordView({ email, recovering, inline }: { email?: string; recovering?: boolean; inline?: boolean }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const valid = pw.length >= 6 && pw === pw2;
  const body = (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault();
      if (!valid) return;
      setBusy(true);
      setErr('');
      try {
        await setPassword(pw);
        setOk(true);
        setPw('');
        setPw2('');
      } catch (er) {
        setErr((er as Error).message);
      } finally {
        setBusy(false);
      }
    }}>
      <input type="email" autoComplete="username" value={email ?? ''} readOnly hidden />
      <label className="text-sm font-semibold">{recovering ? t('Contraseña nueva') : t('Contraseña')}
        <input id="new-password" type={show ? 'text' : 'password'} className="field mt-1" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" placeholder={t('Mínimo 6 caracteres')} />
      </label>
      <label className="text-sm font-semibold">{t('Repítela')}
        <input id="new-password-2" type={show ? 'text' : 'password'} className="field mt-1" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
      </label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t('Mostrar')}</label>
      {pw2 && pw !== pw2 && <p className="text-sm warn font-semibold">{t('No coinciden.')}</p>}
      {pw && pw.length < 6 && <p className="text-sm muted">{t('Necesita al menos 6 caracteres.')}</p>}
      {err && <p className="conflict text-sm font-semibold">{err}</p>}
      {ok && <p className="text-sm font-semibold" style={{ color: 'var(--brand)' }}>{t('Contraseña guardada.')}</p>}
      <button type="submit" className="btn btn-primary w-full" disabled={!valid || busy}>{busy ? t('Guardando…') : t('Guardar contraseña')}</button>
    </form>
  );
  if (inline) return body;
  return (
    <Shell>
      <div className="mb-4"><Logo size={44} /></div>
      <h1 className="text-2xl font-bold mb-1">{recovering ? t('Pon una contraseña nueva') : t('Crea tu contraseña')}</h1>
      <p className="muted mb-6">{recovering ? t('Elige una contraseña nueva para tu cuenta.') : t('Así la próxima vez entrarás con tu email y tu contraseña, sin esperar correos.')}{email ? ` Cuenta: ${email}.` : ''}</p>
      {body}
      <p className="text-xs muted mt-6 text-center">
        <button className="underline" onClick={() => void supabase!.auth.signOut()}>{t('Cerrar sesión')}</button>
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh flex items-center justify-center p-4">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}

/** Ilustración: un día de la casa en la cinta (cada fila, un miembro). */
function RhythmPreview() {
  const rows: { color: string; label: string; blocks: [number, number, number?][] }[] = [
    { color: '#8e5bb5', label: t('Ella'), blocks: [[4, 10], [16, 30, 0.85], [36, 46], [60, 74, 0.85], [80, 88]] },
    { color: '#3d7ea6', label: t('Él'), blocks: [[2, 40], [52, 58], [70, 96]] },
    { color: '#d49a2a', label: t('Perra'), blocks: [[4, 7], [8, 12], [24, 27], [36, 40], [52, 58], [66, 70], [82, 86]] },
  ];
  return (
    <div className="card p-4" aria-hidden="true">
      <div className="flex justify-between mono text-[10px] muted mb-2 pl-7"><span>06</span><span>12</span><span>18</span><span>24</span></div>
      <div className="flex flex-col gap-2">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full shrink-0" style={{ background: r.color }} />
            <div className="relative flex-1 h-6 rounded-md" style={{ background: 'var(--bg-deep)' }}>
              {r.blocks.map(([a, b, o], i) => (
                <span key={i} className="absolute top-1 bottom-1 rounded-[4px]" style={{ left: `${a}%`, width: `${b - a}%`, background: r.color, opacity: o ?? 1 }} />
              ))}
            </div>
          </div>
        ))}
        <div className="relative h-0 ml-7">
          <span className="absolute -top-[5.4rem] h-[5.2rem] w-0.5 rounded" style={{ left: '48%', background: 'var(--sun)' }} />
        </div>
      </div>
    </div>
  );
}
