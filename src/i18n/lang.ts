/** Idioma de la app (por dispositivo). Cambiarlo recarga la app. */
export type Lang = 'es' | 'en' | 'nb';
export const LANGS: { id: Lang; label: string; flag: string }[] = [
  { id: 'es', label: 'Español', flag: '🇪🇸' },
  { id: 'en', label: 'English', flag: '🇬🇧' },
  { id: 'nb', label: 'Norsk', flag: '🇳🇴' },
];
const KEY = 'houserhythm:lang';

function detect(): Lang {
  if (typeof window === 'undefined') return 'es';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'es' || saved === 'en' || saved === 'nb') return saved;
  } catch { /* sin almacenamiento */ }
  const nav = typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language ?? 'es').toLowerCase() : 'es';
  if (nav.startsWith('nb') || nav.startsWith('no') || nav.startsWith('nn')) return 'nb';
  if (nav.startsWith('es')) return 'es';
  if (nav.startsWith('en')) return 'en';
  return 'es';
}

export const lang: Lang = detect();
if (typeof document !== 'undefined') document.documentElement.lang = lang === 'nb' ? 'nb' : lang;
export const hasChosenLang = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };

export function setLang(l: Lang, reload = true) {
  try { localStorage.setItem(KEY, l); } catch { /* sin almacenamiento */ }
  if (reload && l !== lang) location.reload();
}

/** Para fechas y números con el formato del idioma. */
export const locale = { es: 'es-ES', en: 'en-GB', nb: 'nb-NO' }[lang];
