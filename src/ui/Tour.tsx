import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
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
  { title: 'Bienvenida a HouseRhythm', text: 'La agenda de toda la casa en un sitio: personas, mascotas y quién se encarga de qué. Te la enseño en un minuto.' },
  { target: 'now', tab: 'now', title: 'Ahora', text: 'Lo que toca en este momento y cuánto queda. Debajo, solo lo siguiente. Lo demás puede esperar.' },
  { target: 'days', tab: 'agenda', title: 'Tu semana', text: 'Toca un día para verlo. El punto amarillo es hoy; si sale uno rojo, hay algo que resolver ese día.' },
  { target: 'filters', tab: 'agenda', title: 'Solo lo tuyo, o todo', text: 'Mira solo tu agenda o combina personas y mascotas: por ejemplo, tú y Sansa.' },
  { target: 'fab', tab: 'agenda', title: 'Añadir algo', text: 'Con este botón añades lo que sea de dos formas: pidiéndoselo al organizador con tus palabras o rellenándolo tú. Puedes elegir con quién va cada cosa.' },
  { target: 'weektools', tab: 'agenda', title: 'El organizador', text: 'Pídele que organice la semana, copie lo de la pasada o reparta tareas. Y aquí marcas una ausencia: te digo qué queda sin cubrir.' },
  { target: 'nav-shop', tab: 'agenda', title: 'La compra', text: 'Listas compartidas con vuestros productos de siempre. Se pueden unir a una tarea para tacharlas en el súper.' },
  { target: 'nav-tasks', tab: 'agenda', title: 'Tareas', text: 'Apunta tareas en un momento: sin asignar, para quien esté libre o para ti. Desde aquí también se reparten las pendientes.' },
  { target: 'nav-more', tab: 'agenda', title: 'Familia y ajustes', text: 'En «Más» están la familia (añadir e invitar), la biblioteca de actividades y los ajustes.' },
  { target: 'organizer', tab: 'agenda', title: 'El organizador', text: 'Cuéntale qué hay que organizar («mañana tengo médico a las 10, va Cristian») y te propone bloques. También puede proponer mover o quitar cosas, pero nada cambia hasta que tú lo confirmas.' },
  { target: 'bell', tab: 'agenda', title: 'Avisos', text: 'Aquí verás cuando alguien cambie algo que creaste, te deje una nota o te encargue algo.' },
  { title: '¡Lista!', text: 'Si quieres repetir este recorrido, está en Más → Ajustes.' },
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
        <div className="eyebrow mb-1">{i + 1} de {STEPS.length}</div>
        <h2 className="text-xl font-bold mb-1">{step.title}</h2>
        <p className="text-[15px] muted">{step.text}</p>
        <div className="flex items-center gap-1 mt-4">
          {STEPS.map((_, k) => (
            <span key={k} className="h-1.5 rounded-full transition-all" style={{ width: k === i ? 18 : 6, background: k <= i ? 'var(--brand)' : 'var(--line)' }} />
          ))}
        </div>
        <div className="flex gap-2 mt-4">
          {!last && <button className="btn btn-ghost" onClick={close}>Saltar</button>}
          {i > 0 && !last && <button className="btn btn-ghost" onClick={() => setI(i - 1)} aria-label="Anterior">Atrás</button>}
          <button className="btn btn-primary flex-1" onClick={() => (last ? close() : setI(i + 1))}>{last ? 'Empezar' : i === 0 ? 'Enséñamela' : 'Siguiente'}</button>
        </div>
      </div>
    </div>
  );
}
