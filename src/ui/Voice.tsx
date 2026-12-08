import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

type Rec = {
  lang: string; continuous: boolean; interimResults: boolean;
  start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};

const Ctor = (): (new () => Rec) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const canDictate = () => typeof window !== 'undefined' && !!Ctor();

/**
 * Botón de micrófono: dicta en español y va escribiendo en el cuadro de texto.
 * Si el navegador no sabe dictar, se puede usar el micrófono del teclado del iPhone.
 */
export function MicButton({ value, onText, onError }: { value: string; onText: (t: string) => void; onError?: (msg: string) => void }) {
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  const base = useRef('');
  useEffect(() => () => rec.current?.abort(), []);
  const C = Ctor();
  if (!C) return null;

  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new C();
    r.lang = 'es-ES';
    r.continuous = true;
    r.interimResults = true;
    base.current = value ? `${value.trim()} ` : '';
    r.onresult = (e) => {
      let finalText = '';
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      onText(`${base.current}${finalText}${interim}`.replace(/\s+/g, ' '));
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') onError?.('No tengo permiso para el micrófono. Puedes usar el micrófono del teclado.');
      setOn(false);
    };
    r.onend = () => setOn(false);
    rec.current = r;
    try { r.start(); setOn(true); } catch { setOn(false); }
  };

  return (
    <button type="button" onClick={toggle} aria-pressed={on} aria-label={on ? 'Parar de dictar' : 'Dictar con la voz'}
      className={`btn !px-3.5 shrink-0 ${on ? '' : 'btn-soft'}`} style={on ? { background: 'var(--conflict)', color: '#fff' } : undefined}>
      <Icon name={on ? 'stop' : 'mic'} size={20} />
    </button>
  );
}
