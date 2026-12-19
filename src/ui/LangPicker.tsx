import { lang, LANGS, setLang } from '../i18n';

/** Español · English · Norsk. Al cambiar, la app se recarga en ese idioma. */
export function LangPicker({ compact }: { compact?: boolean }) {
  return (
    <div className={`flex gap-2 ${compact ? 'justify-center' : 'flex-wrap'}`} role="radiogroup" aria-label="Idioma · Language · Språk">
      {LANGS.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} aria-pressed={lang === l.id} className={`chip ${compact ? '!min-h-9 text-sm' : ''}`} onClick={() => setLang(l.id)}>
          <span aria-hidden>{l.flag}</span> {compact ? (l.id === 'nb' ? 'NO' : l.id.toUpperCase()) : l.label}
        </button>
      ))}
    </div>
  );
}
