import { useState } from 'react';
import { t } from '../i18n';
import type { HouseData, Member } from '../core/model';
import { setMe } from '../store';
import { Avatar } from './controls';
import { Logo } from './icons';

/** Aviso que se muestra en las pantallas simuladas. */
export function SimBanner() {
  return (
    <div className="rounded-xl px-3 py-2 mb-4 text-xs font-semibold" style={{ background: 'var(--warn-bg)', color: 'var(--warn)' }}>
      {t('Simulación: así funcionará cuando conectemos las cuentas. No se envía ningún correo.')}
    </div>
  );
}

/** Entrar con email (simulado): escribir el correo → abrir el enlace del correo. */
export function SimLogin({ title, subtitle, onDone }: { title: string; subtitle: string; onDone: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <div>
      <SimBanner />
      <div className="mb-4"><Logo size={44} /></div>
      <h1 className="text-2xl font-bold mb-1">{title}</h1>
      <p className="muted mb-6">{subtitle}</p>
      {!sent ? (
        <>
          <input id="sim-email" type="email" className="field mb-3" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('tu@email.com')} autoComplete="off" />
          <button className="btn btn-primary w-full" disabled={!email.includes('@')} onClick={() => setSent(true)}>{t('Enviarme el enlace')}</button>
          <p className="text-xs muted mt-2">{t('Sin contraseñas: te llega un enlace y al pulsarlo ya estás dentro.')}</p>
        </>
      ) : (
        <>
          <p className="font-semibold mb-2">{t('Revisa tu correo')}</p>
          <div className="card p-4 mb-3">
            <div className="text-xs muted">{t('De: HouseRhythm · Para: ')}{email}</div>
            <div className="font-bold mt-1">{t('Tu enlace para entrar')}</div>
            <p className="text-sm muted mt-2 mb-3">{t('Pulsa el botón para entrar en HouseRhythm. El enlace caduca en 1 hora.')}</p>
            <button className="btn btn-primary w-full" onClick={() => onDone(email)}>{t('Entrar en HouseRhythm')}</button>
          </div>
          <button className="text-sm underline muted" onClick={() => setSent(false)}>{t('Cambiar el email')}</button>
        </>
      )}
    </div>
  );
}

type Step = 'whatsapp' | 'login' | 'claim' | 'done';

/** Recorrido simulado de lo que vive la persona invitada, de WhatsApp a «Soy Cristian». */
export function AccountTour({ data, inviterId, onClose }: { data: HouseData; inviterId: string | null; onClose: () => void }) {
  const [step, setStep] = useState<Step>('whatsapp');
  const [chosen, setChosen] = useState<Member | null>(null);
  const inviter = data.members.find((m) => m.id === inviterId);
  const candidates = data.members.filter((m) => m.kind === 'person' && m.canCare && m.id !== inviterId);
  const house = data.household.name;
  const link = `${location.origin}${location.pathname}?invite=7f3a…`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" style={{ background: 'var(--bg)' }} role="dialog" aria-modal="true" aria-label={t('Simulación de invitación')}>
      <div className="max-w-sm mx-auto p-4 pb-10" style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
        <div className="flex justify-between items-center mb-4">
          <span className="text-sm font-bold muted">{t('Lo que ve la persona invitada')}</span>
          <button className="btn btn-ghost !min-h-9 !px-3" onClick={onClose} aria-label={t('Cerrar')}>✕</button>
        </div>

        {step === 'whatsapp' && (
          <>
            <SimBanner />
            <p className="font-semibold mb-3">{t('1. Le llega tu mensaje por WhatsApp')}</p>
            <div className="rounded-2xl p-3" style={{ background: '#0b141a' }}>
              <div className="text-xs mb-2" style={{ color: '#8696a0' }}>{inviter?.name ?? t('Tu familia')}</div>
              <div className="rounded-xl p-3 max-w-[85%]" style={{ background: '#005c4b', color: '#e9edef' }}>
                <p className="text-sm">{t('Únete a ')}{house}{t(' en HouseRhythm 👇')}</p>
                <p className="text-sm underline break-all mt-1" style={{ color: '#53bdeb' }}>{link}</p>
              </div>
            </div>
            <button className="btn btn-primary w-full mt-4" onClick={() => setStep('login')}>{t('Abrir el enlace')}</button>
          </>
        )}

        {step === 'login' && (
          <>
            <p className="font-semibold mb-3">{t('2. Se registra con su email')}</p>
            <SimLogin title={`${inviter?.name ?? t('Alguien')} te invita a ${house}`} subtitle="Entra con tu email para unirte a la familia." onDone={() => setStep('claim')} />
          </>
        )}

        {step === 'claim' && (
          <>
            <SimBanner />
            <p className="font-semibold mb-3">{t('3. Elige quién es')}</p>
            
            <h1 className="text-xl font-bold mb-1">{t('Te has unido a ')}{house}</h1>
            <p className="muted text-sm mb-4">{t('¿Quién eres?')}</p>
            <div className="flex flex-col gap-2">
              {candidates.map((m) => (
                <button key={m.id} className="btn btn-ghost flex items-center gap-3 !justify-start" onClick={() => { setChosen(m); setStep('done'); }}>
                  <Avatar member={m} size={36} /> {t('Soy ')}{m.name}
                </button>
              ))}
              <button className="btn btn-ghost" onClick={() => setStep('done')}>{t('No estoy en la lista (crearía su perfil)')}</button>
            </div>
            {candidates.length === 0 && <p className="text-xs muted mt-3">{t('Si antes añades a esa persona en Familia (adulto), aparecerá aquí para que solo tenga que tocar su nombre.')}</p>}
          </>
        )}

        {step === 'done' && (
          <>
            <SimBanner />
            <div className="mb-4"><Logo size={44} /></div>
            <h1 className="text-xl font-bold mb-2">{chosen ? t('{name} ya está dentro', { name: chosen.name }) : t('Ya está dentro')}</h1>
            <p className="muted mb-6">
              {t('A partir de aquí ve la misma agenda que tú, con su parte destacada. Lo que cambie uno le llega al otro sin recargar, y las notas y encargos aparecen en su 🔔.')}
            </p>
            {chosen && (
              <button className="btn btn-primary w-full" onClick={() => { setMe(chosen.id); onClose(); }}>{t('Ver la app como ')}{chosen.name}</button>
            )}
            <button className="btn btn-ghost w-full mt-2" onClick={onClose}>{t('Volver a mi vista')}</button>
          </>
        )}
      </div>
    </div>
  );
}
