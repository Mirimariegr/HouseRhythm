import { useSyncExternalStore } from 'react';

/** Partes opcionales de la app. Se pueden apagar en Ajustes para que haya menos cosas a la vista. */
export interface Features {
  shop: boolean;
  goals: boolean;
  checklist: boolean;
  howItWent: boolean;
  focus: boolean;
  food: boolean;
}

export const FEATURE_INFO: { key: keyof Features; label: string; hint: string; tips: string[] }[] = [
  { key: 'food', label: '🥗 Comida', hint: 'Menú de la semana, kcal, peso y medidas, y la compra que sale sola del menú.', tips: [
    'Toca el nombre de cada persona arriba del menú para poner su plan (kcal, proteína, lo que no come). Cualquiera de la casa puede organizarlo.',
    'Empieza con 3 o 4 comidas, o pulsa ✨ Sugerir y el organizador te propone el menú según el plan de cada uno.',
    'Pulsa «Hacer la lista de la compra» y los ingredientes del menú pasan a tu lista.',
    'Al comer, toca ✓. Si comes algo distinto, añádelo en «Hoy» y se suma a las kcal.',
    'Si a alguien le faltan o le sobran kcal, el menú te avisa. El peso y las medidas solo los ve cada uno.',
  ] },
  { key: 'shop', label: '🛒 Compra', hint: 'Listas de la compra y la pestaña Compra.', tips: [
    'Ten una lista por tienda («la del súper», «la de la fruta»). Los productos habituales se quedan guardados.',
    'Cuando vayas a comprar, crea «una compra» desde la lista: solo verás lo que toca esa vez.',
    'Lo que no encuentres se pasa solo a la próxima compra.',
  ] },
  { key: 'goals', label: '🎯 Retos de la semana', hint: 'Horas o veces por semana (correr 3 veces, estudiar 5 h…).', tips: [
    'Pon retos pequeños y alcanzables: «correr 2 veces» mejor que «correr todos los días».',
    'Lo que marques como hecho en la agenda cuenta solo si el título coincide («Correr»).',
    'Cada semana que lo cumples suma a tu racha 🔥. Si una semana no sale, no pasa nada: la racha guarda tu mejor marca.',
  ] },
  { key: 'checklist', label: '✅ Checklist en los planes', hint: 'Pasos o pendientes dentro de un bloque.', tips: [
    'Útil para «Veterinario: llevar la cartilla» o los pasos de una tarea grande.',
    '«Se reinicia cada vez» para rutinas; «se arrastran» para pendientes que quedan para la próxima.',
  ] },
  { key: 'howItWent', label: '👍 «¿Cómo ha ido?»', hint: 'Apuntar si se hizo. Ayuda al organizador a ajustar horarios.', tips: [
    'Sale en «Ahora» cuando ya ha pasado la hora. Un toque basta.',
    'Con eso el organizador aprende cuánto os cuesta de verdad cada cosa.',
  ] },
  { key: 'focus', label: '▶ Modo foco («Empezar»)', hint: 'Cuenta atrás con aviso a falta de 5 minutos.', tips: [
    'Toca «Empezar» en lo que toca ahora: verás solo eso y el tiempo que queda.',
    'A falta de 5 minutos te avisa para cerrar con calma.',
  ] },
];

const KEY = 'houserhythm:features';
const DEFAULTS: Features = { shop: true, goals: true, checklist: true, howItWent: true, focus: true, food: false };
/** Casa nueva: lo básico encendido y los extras apagados, para no abrumar. */
const STARTER: Partial<Features> = { shop: false, goals: false, focus: false, food: false };
const listeners = new Set<() => void>();
let cache: Features | undefined;

function read(): Features {
  if (cache) return cache;
  try { cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { cache = DEFAULTS; }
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
