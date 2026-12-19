import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { t, t as tx } from '../i18n';
import type { Tab } from './ctx';
import { Logo } from './icons';

const KEY = 'houserhythm:tour:v1';

export function tourSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return true;
  }
}
function markTourSeen() {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* sin almacenamiento */
  }
}
/** Para volver a ver el tour desde Ajustes. */
export function replayTour() {
  window.dispatchEvent(new Event('hr:tour'));
}

interface Step {
  target?: string;
  tab?: Tab;
  title: string;
  text: string;
}

const STEPS: Step[] = [
  { target: 'now', tab: 'now', title: '1. Ahora', text: tx('Lo que toca en este momento y cuánto queda. Cuando acabes, toca «Hecho». Lo demás puede esperar.') },
  { target: 'fab', tab: 'now', title: tx('2. Añadir algo'), text: tx('Con este botón añades lo que sea: díselo al organizador con tus palabras («el jueves tengo médico a las 10») o rellénalo tú.') },
  { target: 'days', tab: 'agenda', title: '3. Tu semana', text: tx('Aquí ves la semana de toda la casa: lo que tiene hora (trabajo, médico, paseos).') },
  { target: 'nav-casa', tab: 'casa', title: '4. Casa', text: tx('¡Listo! Las tareas del hogar: cada cuánto tocan, quién las hace y estrellas ⭐ para canjear premios. Los avisos del móvil, en Más → Ajustes.') },
];

/** Recorrido de bienvenida: resalta cada parte de la pantalla con una explicación corta. */
export function Tour({ goto }: { goto: (t: Tab) => void }) {
  const [open, setOpen] = useState(() => !tourSeen());
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = STEPS[i];

  useEffect(() => {
    const h = () => {
      setI(0);
      setOpen(true);
    };
    window.addEventListener('hr:tour', h);
    return () => window.removeEventListener('hr:tour', h);
  }, []);

  const measure = useCallback(() => {
    if (!step?.target) return setRect(null);
    const el = [...document.querySelectorAll(`[data-tour="${step.target}"]`)].find((x) => (x as HTMLElement).getClientRects().length > 0);
    if (!el) return setRect(null);
    el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
    setRect(el.getBoundingClientRect());
  }, [step]);

  useLayoutEffect(() => {
    if (!open) return;
    if (step.tab) goto(step.tab);
    const t = setTimeout(measure, 80);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, [open, i, step, goto, measure]);

  if (!open) return null;
  const close = () => {
    markTourSeen();
    setOpen(false);
    goto('now');
  };
  const last = i === STEPS.length - 1;
  const pad = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardW = Math.min(340, vw - 32);
  let cardStyle: React.CSSProperties;
  if (rect) {
    const below = rect.bottom + 200 < vh;
    const left = Math.min(Math.max(16, rect.left + rect.width / 2 - cardW / 2), vw - cardW - 16);
    cardStyle = below ? { top: rect.bottom + pad + 12, left, width: cardW } : { bottom: vh - rect.top + pad + 12, left, width: cardW };
  } else {
    cardStyle = { top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: cardW };
  }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Tour: ${step.title}`}>
      {rect ? (
        <div
          className="absolute rounded-2xl transition-all duration-200 pointer-events-none"
          style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: '0 0 0 9999px rgba(10, 16, 14, 0.62), 0 0 0 3px var(--sun)' }}
        />
      ) : (
        <div className="absolute inset-0" style={{ background: 'rgba(10, 16, 14, 0.62)' }} />
      )}
      <div className="absolute rounded-[1.3rem] p-5 sheet-in" style={{ ...cardStyle, background: 'var(--card)', boxShadow: '0 12px 40px rgba(0,0,0,.25)' }}>
        {!rect && <div className="mb-3"><Logo size={44} /></div>}
        <div className="eyebrow mb-1">{i + 1}{t(' de ')}{STEPS.length}</div>
        <h2 className="text-xl font-bold mb-1">{step.title}</h2>
        <p className="text-[15px] muted">{step.text}</p>
        <div className="flex items-center gap-1 mt-4">
          {STEPS.map((_, k) => (
            <span key={k} className="h-1.5 rounded-full transition-all" style={{ width: k === i ? 18 : 6, background: k <= i ? 'var(--brand)' : 'var(--line)' }} />
          ))}
        </div>
        <div className="flex gap-2 mt-4">
          {!last && <button className="btn btn-ghost" onClick={close}>{t('Saltar')}</button>}
          {i > 0 && !last && <button className="btn btn-ghost" onClick={() => setI(i - 1)} aria-label={t('Anterior')}>{t('Atrás')}</button>}
          <button className="btn btn-primary flex-1" onClick={() => (last ? close() : setI(i + 1))}>{last ? tx('Empezar') : i === 0 ? tx('Enséñamela') : tx('Siguiente')}</button>
        </div>
      </div>
    </div>
  );
}
