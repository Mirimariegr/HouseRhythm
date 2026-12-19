import { t } from '../i18n';
import { useSyncExternalStore } from 'react';

/** Partes opcionales de la app. Se pueden apagar en Ajustes para que haya menos cosas a la vista. */
export interface Features {
  shop: boolean;
  goals: boolean;
  checklist: boolean;
  howItWent: boolean;
  focus: boolean;
  insights: boolean;
}

export const FEATURE_INFO: { key: keyof Features; label: string; hint: string; tips: string[] }[] = [
  { key: 'shop', label: t('🛒 Listas por tienda (avanzado)'), hint: t('Compras por tienda con precios, en Más. Para la compra normal no hace falta: usa la tarea «Hacer la compra» de Casa.'), tips: [
    t('Ten una lista por tienda («la del súper», «la de la fruta»). Los productos habituales se quedan guardados.'),
    t('Cuando vayas a comprar, crea «una compra» desde la lista: solo verás lo que toca esa vez.'),
    t('Lo que no encuentres se pasa solo a la próxima compra.'),
  ] },
  { key: 'insights', label: t('📈 «Cómo va»'), hint: t('Lo que se ha hecho y cuánto tiempo lleva cada cosa, en Más.'), tips: [t('Útil cuando ya lleváis unas semanas apuntando lo que hacéis.')] },
  { key: 'goals', label: t('🎯 Retos de la semana'), hint: t('Horas o veces por semana (correr 3 veces, estudiar 5 h…).'), tips: [
    t('Pon retos pequeños y alcanzables: «correr 2 veces» mejor que «correr todos los días».'),
    t('Lo que marques como hecho en la agenda cuenta solo si el título coincide («Correr»).'),
    t('Cada semana que lo cumples suma a tu racha 🔥. Si una semana no sale, no pasa nada: la racha guarda tu mejor marca.'),
  ] },
  { key: 'checklist', label: t('✅ Checklist en los planes'), hint: t('Pasos o pendientes dentro de un bloque.'), tips: [
    t('Útil para «Veterinario: llevar la cartilla» o los pasos de una tarea grande.'),
    t('«Se reinicia cada vez» para rutinas; «se arrastran» para pendientes que quedan para la próxima.'),
  ] },
  { key: 'howItWent', label: t('👍 «¿Cómo ha ido?»'), hint: t('Apuntar si se hizo. Ayuda al organizador a ajustar horarios.'), tips: [
    t('Sale en «Ahora» cuando ya ha pasado la hora. Un toque basta.'),
    t('Con eso el organizador aprende cuánto os cuesta de verdad cada cosa.'),
  ] },
  { key: 'focus', label: t('▶ Modo foco («Empezar»)'), hint: t('Cuenta atrás con aviso a falta de 5 minutos.'), tips: [
    t('Toca «Empezar» en lo que toca ahora: verás solo eso y el tiempo que queda.'),
    t('A falta de 5 minutos te avisa para cerrar con calma.'),
  ] },
];

const KEY = 'houserhythm:features';
const DEFAULTS: Features = { shop: false, goals: false, checklist: true, howItWent: false, focus: true, insights: false };
/** Casa nueva: lo básico encendido y los extras apagados, para no abrumar. */
const STARTER: Partial<Features> = { shop: false, goals: false, focus: false };
const listeners = new Set<() => void>();
let cache: Features | undefined;

function read(): Features {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    // Versión 2 (con Casa): lo que se solapa se apaga una vez; quien lo quiera lo vuelve a encender.
    if (!localStorage.getItem(`${KEY}:v2`)) {
      cache = { ...cache!, goals: false, howItWent: false, insights: false };
      localStorage.setItem(KEY, JSON.stringify(cache));
      localStorage.setItem(`${KEY}:v2`, '1');
    }
  } catch { cache = DEFAULTS; }
  return cache!;
}

export function setFeature(k: keyof Features, on: boolean) {
  cache = { ...read(), [k]: on };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* sin almacenamiento */ }
  listeners.forEach((l) => l());
}

export function useFeatures(): Features {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => DEFAULTS);
}

/** Al crear una casa nueva: empezar con lo básico. */
export function starterFeatures() {
  cache = { ...read(), ...STARTER };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* sin almacenamiento */ }
  listeners.forEach((l) => l());
}
