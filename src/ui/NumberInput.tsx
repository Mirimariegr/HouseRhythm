import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number;
  onValue: (n: number) => void;
  /** Valor que se usa si se deja vacío al salir. */
  fallback?: number;
  decimals?: boolean;
};

/**
 * Campo numérico cómodo en el móvil: al tocarlo se selecciona todo (lo que escribes sustituye),
 * se puede dejar vacío mientras escribes y admite coma decimal.
 */
export function NumberInput({ value, onValue, fallback = 0, decimals = false, className = '', ...rest }: Props) {
  const [text, setText] = useState(String(value).replace('.', ','));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value).replace('.', ','));
  }, [value]);
  return (
    <input
      {...rest}
      type="text"
      inputMode={decimals ? 'decimal' : 'numeric'}
      enterKeyHint="done"
      className={className}
      value={text}
      onFocus={(e) => {
        focused.current = true;
        const el = e.currentTarget;
        requestAnimationFrame(() => el.select());
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(decimals ? /[^\d.,]/g : /[^\d]/g, '');
        setText(raw);
        const n = parseFloat(raw.replace(',', '.'));
        if (Number.isFinite(n)) onValue(n);
      }}
      onBlur={() => {
        focused.current = false;
        const n = parseFloat(text.replace(',', '.'));
        const v = Number.isFinite(n) ? n : fallback;
        if (!Number.isFinite(n)) onValue(v);
        setText(String(v).replace('.', ','));
      }}
    />
  );
}
