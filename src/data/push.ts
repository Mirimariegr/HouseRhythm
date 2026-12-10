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
    if (r.status === 404) return 'no-function';
    if (!r.ok) return null;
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
  if (!key) throw new Error('La función «push» no ha podido preparar las claves. Vuelve a desplegarla con el código más reciente.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Sin permiso para avisar. Actívalo en los ajustes del navegador para esta web.');
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`));
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !(await sameKey(sub, key))) { await sub.unsubscribe(); sub = null; }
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

export interface TestResult { sent: number; devices?: number; errors?: { service: string; status?: number; reason: string }[]; keyMismatch?: boolean }

/** ¿La suscripción de este móvil se hizo con la clave que tiene ahora el servidor? */
async function sameKey(sub: PushSubscription, key: string): Promise<boolean> {
  const k = sub.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k);
  const b = b64(key);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export async function sendTest(): Promise<TestResult> {
  const { data, error } = await supabase!.functions.invoke('push', { body: { test: true } });
  if (error) throw new Error(error.message);
  const r = data as TestResult & { publicKey?: string };
  const sub = await currentSubscription();
  if (sub && r.publicKey) r.keyMismatch = !(await sameKey(sub, r.publicKey));
  return r;
}

/** Explica en cristiano lo que ha contestado el servicio de avisos del móvil. */
export function explainTest(r: TestResult): string | null {
  if (r.keyMismatch) return 'Este móvil se suscribió con unas claves antiguas. Pulsa «Desactivar» y vuelve a activarlos.';
  if (!r.devices) return 'El servidor no tiene ningún móvil tuyo apuntado. Pulsa «Desactivar» y vuelve a activarlos.';
  if (r.sent > 0) return null;
  const e = r.errors?.[0];
  if (!e) return 'No ha llegado a ningún móvil.';
  const apple = e.service.includes('apple');
  if (e.status === 403 && /Vapid|mismatch/i.test(e.reason)) return 'Las claves no coinciden. Pulsa «Desactivar» y vuelve a activarlos.';
  if (e.status === 403) return `${apple ? 'Apple' : 'El servicio de avisos'} rechaza la firma (${e.reason || '403'}). Vuelve a desplegar la función «push» con el código más reciente.`;
  if (e.status === 404 || e.status === 410) return 'La suscripción de este móvil ha caducado. Pulsa «Desactivar» y vuelve a activarlos.';
  return `No se ha podido enviar (${e.status ?? ''} ${e.reason}).`.replace(/\s+/g, ' ');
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

export interface PushCheck { ok: boolean; text: string; fix?: string }

/** Revisa paso a paso por qué no llegan los avisos a este móvil. */
export async function diagnosePush(householdId: string, memberId: string, linked: boolean): Promise<PushCheck[]> {
  const out: PushCheck[] = [];
  const key = await serverKey();
  out.push(key && key !== 'no-function'
    ? { ok: true, text: 'El servidor de avisos responde.' }
    : { ok: false, text: key === 'no-function' ? 'No encuentro la función «push» en Supabase.' : 'La función «push» no responde bien.', fix: 'Despliega «push» con el código más reciente y «Verify JWT» desactivado.' });
  const perm = 'Notification' in window ? Notification.permission : 'denied';
  out.push(perm === 'granted'
    ? { ok: true, text: 'Este móvil permite avisos de la app.' }
    : { ok: false, text: 'Este móvil no da permiso a la app para avisar.', fix: 'Ajustes del móvil → Notificaciones → HouseRhythm (o el navegador) → Permitir.' });
  const sub = await currentSubscription();
  if (!sub) {
    out.push({ ok: false, text: 'Este móvil no está suscrito.', fix: 'Pulsa «Activar avisos en este móvil».' });
  } else {
    const { data } = await supabase!.from('push_subscriptions').select('member_id').eq('endpoint', sub.endpoint).maybeSingle();
    const stale = key && key !== 'no-function' && !(await sameKey(sub, key));
    out.push(stale
      ? { ok: false, text: 'Este móvil se suscribió con unas claves antiguas del servidor.', fix: 'Pulsa «Desactivar» y vuelve a activarlos.' }
      : !data
      ? { ok: false, text: 'El móvil está suscrito, pero el servidor no lo tiene apuntado.', fix: 'Pulsa «Desactivar» y vuelve a activarlos.' }
      : data.member_id !== memberId
        ? { ok: false, text: 'Este móvil está apuntado a otra persona de la casa.', fix: 'Pulsa «Desactivar» y vuelve a activarlos con tu nombre elegido.' }
        : { ok: true, text: 'El servidor sabe que este móvil es tuyo.' });
  }
  if (!linked) out.push({ ok: false, text: 'Tu ficha no está unida a tu cuenta, así que no se preparan avisos para ti.', fix: 'Pulsa «Unir mi ficha a mi cuenta» aquí abajo.' });

  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const q = () => supabase!.from('push_queue').select('fire_at, title', { count: 'exact' }).eq('household_id', householdId).eq('member_id', memberId);
  const [next, late, sent] = await Promise.all([
    q().is('sent_at', null).gt('fire_at', iso(now)).order('fire_at').limit(1),
    q().is('sent_at', null).lt('fire_at', iso(now - 3 * 60_000)).gt('fire_at', iso(now - 15 * 60_000)).order('fire_at', { ascending: false }).limit(1),
    supabase!.from('push_queue').select('sent_at').eq('household_id', householdId).not('sent_at', 'is', null).order('sent_at', { ascending: false }).limit(1),
  ]);
  if (next.error) {
    out.push({ ok: false, text: 'No puedo leer la cola de avisos.', fix: 'Ejecuta 0006_avisos.sql en Supabase.' });
    return out;
  }
  const hhmm = (s: string) => new Date(s).toLocaleString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  out.push(next.data?.length
    ? { ok: true, text: `Hay ${next.count} avisos preparados para ti. El próximo: ${hhmm(next.data[0].fire_at)} · ${next.data[0].title}` }
    : { ok: false, text: 'No hay avisos preparados para ti en los próximos días.', fix: 'Revisa «¿Cuánto antes?» (no «Sin avisos») y que tengas cosas asignadas a ti.' });
  if (late.data?.length) {
    out.push({ ok: false, text: `Hay ${late.count} avisos de hace unos minutos que el servidor no ha enviado (el último: ${hhmm(late.data[0].fire_at)}).`, fix: 'El temporizador de Supabase no llama a «push»: vuelve a ejecutar 0006_avisos.sql y comprueba que «push» tiene «Verify JWT» desactivado.' });
  } else if (sent.data?.length) {
    out.push({ ok: true, text: `El servidor envía avisos (el último, ${hhmm(sent.data[0].sent_at as string)}).` });
  }
  return out;
}
