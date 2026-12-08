import { useSyncExternalStore } from 'react';

/** Partes opcionales de la app. Se pueden apagar en Ajustes para que haya menos cosas a la vista. */
export interface Features {
  shop: boolean;
  goals: boolean;
  checklist: boolean;
  howItWent: boolean;
  focus: boolean;
}

export const FEATURE_INFO: { key: keyof Features; label: string; hint: string }[] = [
  { key: 'shop', label: '🛒 Compra', hint: 'Listas de la compra y la pestaña Compra.' },
  { key: 'goals', label: '🎯 Objetivos de la semana', hint: 'Horas o veces por semana (Reliotek, deporte…).' },
  { key: 'checklist', label: '✅ Checklist en los planes', hint: 'Pasos o pendientes dentro de un bloque.' },
  { key: 'howItWent', label: '👍 «¿Cómo ha ido?»', hint: 'Apuntar si se hizo. Ayuda al organizador a ajustar horarios.' },
  { key: 'focus', label: '▶ Modo foco («Empezar»)', hint: 'Cuenta atrás con aviso a falta de 5 minutos.' },
];

const KEY = 'houserhythm:features';
const DEFAULTS: Features = { shop: true, goals: true, checklist: true, howItWent: true, focus: true };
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
