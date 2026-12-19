import { useEffect, useState, type ReactNode } from 'react';
import type { Member } from '../core/model';
import { S, t, t as tx } from '../i18n';
import { Icon } from './icons';

export function Avatar({ member, size = 32, faded = false }: { member?: Member; size?: number; faded?: boolean }) {
  const style = { width: size, height: size, background: member?.color ?? '#999', opacity: faded ? 0.55 : 1, fontSize: size * 0.55 };
  const a = member?.avatar;
  if (a && (a.startsWith('data:') || a.startsWith('http'))) {
    return <img src={a} alt={member?.name} className="rounded-full object-cover shrink-0" style={{ ...style, border: `2px solid ${member?.color}` }} />;
  }
  return (
    <span aria-label={member?.name} className="rounded-full shrink-0 inline-flex items-center justify-center text-white font-semibold" style={style}>
      {a || member?.name.slice(0, 1).toUpperCase() || '?'}
    </span>
  );
}

let openSheets = 0;

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    openSheets++;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      // Con varias fichas abiertas, la página no vuelve a desplazarse hasta cerrar la última.
      if (--openSheets <= 0) { openSheets = 0; document.body.style.overflow = ''; }
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label={S.cancel} className="absolute inset-0" style={{ background: 'rgba(12, 17, 15, 0.45)' }} onClick={onClose} />
      <div className={`sheet-in relative w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'} max-h-[92dvh] overflow-y-auto rounded-t-[1.6rem] sm:rounded-[1.6rem] px-4 pt-2 pb-8`} style={{ background: 'var(--bg)', paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full sm:hidden" style={{ background: 'var(--line)' }} />
        <div className="flex items-center justify-between mb-4 gap-2">
          <h2 className="text-xl font-bold">{title}</h2>
          <button className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: 'var(--bg-deep)' }} onClick={onClose} aria-label={t('Cerrar')}><Icon name="x" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block mb-3">
      <span className="block text-sm font-semibold mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs muted mt-1">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="w-full flex items-center justify-between gap-3 py-2 text-left mb-1">
      <span>
        <span className="block font-semibold text-sm">{label}</span>
        {hint && <span className="block text-xs muted">{hint}</span>}
      </span>
      <span className="relative w-12 h-7 rounded-full shrink-0 transition-colors" style={{ background: checked ? 'var(--brand)' : 'var(--line)' }}>
        <span className="absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ left: checked ? 26 : 4 }} />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-[0.9rem] p-1 gap-1 mb-3" style={{ background: 'var(--bg-deep)' }}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          className="flex-1 min-h-10 rounded-[0.7rem] text-sm font-semibold leading-tight px-1"
          style={value === o.value ? { background: 'var(--card)', boxShadow: 'var(--shadow)' } : { color: 'var(--muted)' }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="flex gap-1 justify-between">
      {WEEK_ORDER.map((d) => {
        const on = value.includes(d);
        return (
          <button
            type="button"
            key={d}
            aria-pressed={on}
            aria-label={S.weekdaysLong[d]}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort())}
            className="chip !px-0 w-10 justify-center font-semibold"
          >
            {S.weekdaysShort[d]}
          </button>
        );
      })}
    </div>
  );
}

export function MemberPicker({ members, value, onChange, allowNone, noneLabel }: {
  members: Member[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {allowNone && (
        <button type="button" className="chip" aria-pressed={!value} onClick={() => onChange(undefined)}>
          {noneLabel ?? tx('Cualquiera')}
        </button>
      )}
      {members.map((m) => (
        <button type="button" key={m.id} className="chip !pl-1" aria-pressed={value === m.id} onClick={() => onChange(m.id)}>
          <Avatar member={m} size={26} /> {m.name}
        </button>
      ))}
    </div>
  );
}

export function IconPicker({ value, options, onChange }: { value?: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {value && !options.includes(value) && (
        <button type="button" aria-pressed className="chip !px-0 w-10 justify-center text-lg">{value}</button>
      )}
      {options.map((i) => (
        <button type="button" key={i} aria-pressed={value === i} onClick={() => onChange(i)} className="chip !px-0 w-10 justify-center text-lg">
          {i}
        </button>
      ))}
      <input aria-label={t('Otro emoji')} placeholder={t('Otro 🙂')} className="chip w-24 text-center text-base" inputMode="text"
        onChange={(e) => {
          const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(e.target.value)].map((x) => x.segment) : [...e.target.value];
          const emoji = seg.reverse().find((g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g));
          if (emoji) { onChange(emoji); e.target.value = ''; }
        }} />
    </div>
  );
}

/** Botón que pide un segundo toque para confirmar (sin diálogos del navegador). */
export function ConfirmButton({ onConfirm, children, confirmLabel = tx('¿Seguro? Toca otra vez'), className = 'btn btn-danger' }: {
  onConfirm: () => void;
  children: ReactNode;
  confirmLabel?: string;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={className} style={armed ? { background: 'var(--conflict)', color: 'white', borderColor: 'var(--conflict)' } : undefined}
      onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>
      {armed ? confirmLabel : children}
    </button>
  );
}
