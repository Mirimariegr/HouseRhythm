// HouseRhythm · Avisos en el móvil (Supabase Edge Function, Deno)
//
// - GET:  devuelve la clave pública de avisos (la necesita el móvil para suscribirse).
// - POST {"run":"due"}: la llama Supabase cada minuto (pg_cron). Envía los avisos de push_queue
//   que ya tocan a los móviles suscritos de esa persona y los marca como enviados.
// - POST {"test":true} con sesión: envía un aviso de prueba a los móviles de quien llama.
//
// Despliegue: crea la función «push» con este código y DESACTIVA «Verify JWT»
// (la llama el temporizador de la base de datos, que no tiene sesión).
//
// Claves de avisos (VAPID): se crean solas la primera vez y se guardan en un almacén privado
// de Supabase Storage («push-config»), al que solo llega esta función. No hay que configurar nada.
// (Si alguien prefiere ponerlas a mano: secretos VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY.)
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo dentro de la función:
// nadie tiene que copiarlos ni pegarlos en ningún sitio.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Sub = { endpoint: string; p256dh: string; auth: string };
type Row = { household_id: string; key: string; member_id: string; title: string; body: string; url: string | null };

type Keys = { publicKey: string; privateKey: string };
type Db = ReturnType<typeof createClient>;
const BUCKET = 'push-config';
let cached: Keys | null = null;

/** Claves de avisos: de los secretos si existen; si no, del almacén privado (y si no hay, se crean). */
async function vapidKeys(db: Db): Promise<Keys> {
  if (cached) return cached;
  const pub = Deno.env.get('VAPID_PUBLIC_KEY');
  const priv = Deno.env.get('VAPID_PRIVATE_KEY');
  if (pub && priv) return (cached = { publicKey: pub, privateKey: priv });
  const read = async () => {
    const { data, error } = await db.storage.from(BUCKET).download('vapid.json');
    return error || !data ? null : (JSON.parse(await data.text()) as Keys);
  };
  const found = await read();
  if (found) return (cached = found);
  await db.storage.createBucket(BUCKET, { public: false }).catch(() => {});
  const fresh = webpush.generateVAPIDKeys() as Keys;
  const { error } = await db.storage.from(BUCKET).upload('vapid.json', new Blob([JSON.stringify(fresh)], { type: 'application/json' }), { upsert: false });
  if (error) {
    const again = await read(); // otra ejecución las creó a la vez
    if (again) return (cached = again);
    throw new Error(`No he podido guardar las claves de avisos: ${error.message}`);
  }
  return (cached = fresh);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !service) return json({ error: 'La función no tiene acceso a la base de datos.' }, 500);
  const db = createClient(url, service, { auth: { persistSession: false } });
  let keys: Keys;
  try { keys = await vapidKeys(db); } catch (e) { return json({ error: (e as Error).message, publicKey: null }, 500); }
  if (req.method === 'GET') return json({ publicKey: keys.publicKey });
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'https://mirimariegr.github.io/HouseRhythm/', keys.publicKey, keys.privateKey);

  // Qué ha contestado Apple / Google / Mozilla: sirve para saber por qué no llega.
  const errors: { service: string; status?: number; reason: string }[] = [];
  const send = async (subs: Sub[], payload: Record<string, unknown>) => {
    let ok = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
        ok++;
      } catch (e) {
        const err = e as { statusCode?: number; body?: string; message?: string };
        const code = err.statusCode;
        errors.push({ service: new URL(s.endpoint).host, status: code, reason: String(err.body || err.message || '').slice(0, 200) });
        // Suscripción caducada o hecha con otras claves: se borra y el móvil tendrá que volver a activarlos.
        if (code === 404 || code === 410 || (code === 403 && /VapidPkHashMismatch|mismatch/i.test(String(err.body)))) {
          await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
        }
      }
    }
    return ok;
  };

  let body: { run?: string; test?: boolean } = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }

  // Aviso de prueba para quien está usando la app.
  if (body.test) {
    const who = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: req.headers.get('Authorization') ?? '', apikey: req.headers.get('apikey') ?? '' } });
    if (!who.ok) return json({ error: 'Tienes que entrar en la app.' }, 401);
    const user = (await who.json()) as { id: string };
    const { data: subs } = await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', user.id);
    const n = await send((subs ?? []) as Sub[], { title: '🔔 Prueba de HouseRhythm', body: 'Así te llegarán los avisos.', tag: 'prueba', url: './' });
    return json({ sent: n, devices: subs?.length ?? 0, errors, publicKey: keys.publicKey });
  }

  // Lo que toca ahora (con 15 min de margen por si el temporizador se retrasa).
  const now = new Date();
  const since = new Date(now.getTime() - 15 * 60_000).toISOString();
  const { data: due, error } = await db.from('push_queue').select('household_id, key, member_id, title, body, url')
    .is('sent_at', null).lte('fire_at', now.toISOString()).gt('fire_at', since).limit(200);
  if (error) return json({ error: error.message }, 500);

  let sent = 0;
  for (const r of (due ?? []) as Row[]) {
    // Marcar primero para no enviarlo dos veces si dos ejecuciones se cruzan.
    const { data: claimed } = await db.from('push_queue').update({ sent_at: now.toISOString() })
      .eq('household_id', r.household_id).eq('key', r.key).is('sent_at', null).select('key');
    if (!claimed?.length) continue;
    const { data: subs } = await db.from('push_subscriptions').select('endpoint, p256dh, auth')
      .eq('household_id', r.household_id).eq('member_id', r.member_id);
    sent += await send((subs ?? []) as Sub[], { title: r.title, body: r.body, tag: r.key, url: r.url ?? './' });
  }
  // Limpieza: lo de hace más de dos días.
  await db.from('push_queue').delete().lt('fire_at', new Date(now.getTime() - 2 * 86400_000).toISOString());
  return json({ due: due?.length ?? 0, sent, errors });
});
