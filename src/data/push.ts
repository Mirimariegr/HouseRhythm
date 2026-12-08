import { supabase } from './supabaseClient';
import type { Reminder } from '../core/reminders';

/** Avisos en el móvil (Web Push). */
export function pushSupported(): boolean {
  return !!supabase && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** iPhone/iPad: solo funciona con la app añadida a la pantalla de inicio. */
export function needsInstallIOS(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  return ios && !standalone;
}

const fnUrl = () => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/push`;

/** Clave pública del servidor; null si aún no se han configurado los avisos en Supabase. */
export async function serverKey(): Promise<string | null | 'no-function'> {
  try {
    const r = await fetch(fnUrl(), { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } });
    if (!r.ok) return 'no-function';
    return ((await r.json()) as { publicKey: string | null }).publicKey;
  } catch {
    return 'no-function';
  }
}

const b64 = (s: string) => {
  const p = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function enablePush(householdId: string, memberId: string): Promise<void> {
  if (!pushSupported()) throw new Error('Este navegador no admite avisos.');
  if (needsInstallIOS()) throw new Error('En iPhone, primero añade la app a la pantalla de inicio (Compartir → «Añadir a pantalla de inicio») y ábrela desde ahí.');
  const key = await serverKey();
  if (key === 'no-function') throw new Error('Falta desplegar la función «push» en Supabase.');
  if (!key) throw new Error('Faltan las claves de avisos en Supabase (mira «Configurar avisos» más abajo).');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Sin permiso para avisar. Actívalo en los ajustes del navegador para esta web.');
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`));
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { error } = await supabase!.from('push_subscriptions').upsert({ endpoint: j.endpoint, household_id: householdId, member_id: memberId, p256dh: j.keys.p256dh, auth: j.keys.auth });
  if (error) throw new Error(error.message.includes('does not exist') || error.code === '42P01' ? 'Falta ejecutar el SQL 0006_avisos.sql en Supabase.' : error.message);
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase?.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

export async function sendTest(): Promise<number> {
  const { data, error } = await supabase!.functions.invoke('push', { body: { test: true } });
  if (error) throw new Error(error.message);
  return (data as { sent: number }).sent;
}

/** Claves VAPID nuevas, generadas en este navegador (la privada solo se ve en pantalla). */
export async function generateVapid(): Promise<{ publicKey: string; privateKey: string }> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const url64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { publicKey: url64(raw), privateKey: jwk.d! };
}

let lastSync = '';
/** Sube los avisos de las próximas horas (sustituye los futuros aún sin enviar). */
export async function syncReminders(householdId: string, reminders: Reminder[]): Promise<void> {
  if (!supabase) return;
  const sig = householdId + JSON.stringify(reminders);
  if (sig === lastSync) return;
  lastSync = sig;
  const now = new Date().toISOString();
  const del = await supabase.from('push_queue').delete().eq('household_id', householdId).is('sent_at', null).gt('fire_at', now);
  if (del.error) { lastSync = ''; return; } // p. ej. falta el SQL: se reintenta más tarde
  if (reminders.length === 0) return;
  const { error } = await supabase.from('push_queue').upsert(reminders.map((r) => ({
    household_id: householdId, key: r.key, member_id: r.memberId, fire_at: r.fireAt, title: r.title, body: r.body, url: r.url ?? null, sent_at: null,
  })), { onConflict: 'household_id,key', ignoreDuplicates: true });
  if (error) lastSync = '';
}
