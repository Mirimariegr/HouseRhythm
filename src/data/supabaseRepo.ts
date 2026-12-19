import type { SupabaseClient } from '@supabase/supabase-js';
import type { CollectionName, HouseData, Household } from '../core/model';
import { COLLECTIONS, type AnyItem, type Repo } from './repo';

/**
 * Cada colección es una tabla con (household_id, id, data jsonb).
 * La seguridad la pone Postgres (RLS): solo ves las casas de las que eres miembro.
 */
const OPTIONAL = new Set<string>(['trips', 'prices', 'logs', 'goals', 'foods', 'recipes', 'meals', 'body', 'chores', 'rewards']);

export function supabaseRepo(db: SupabaseClient, householdId: string): Repo {
  const fail = (e: { message: string } | null) => {
    if (e) throw new Error(e.message);
  };
  return {
    kind: 'supabase',
    async load() {
      const { data: h, error } = await db.from('households').select('*').eq('id', householdId).single();
      fail(error);
      if (!h) return null;
      const out: HouseData = {
        household: { id: h.id, name: h.name, timezone: h.timezone, weekStartsOn: h.week_starts_on, bufferMin: h.buffer_min },
        members: [], templates: [], routines: [], exceptions: [], commitments: [], tasks: [], notes: [], lists: [], products: [], trips: [], prices: [], logs: [], goals: [], foods: [], recipes: [], meals: [], body: [], chores: [], rewards: [], missing: [],
      };
      const results = await Promise.all(COLLECTIONS.map((c) => db.from(c).select('data').eq('household_id', householdId)));
      results.forEach((r, i) => {
        // Tablas añadidas después (compras y precios): si aún no existen, la app abre igual.
        if (r.error && OPTIONAL.has(COLLECTIONS[i])) {
          console.warn(`Falta la tabla ${COLLECTIONS[i]}: ejecuta las migraciones de supabase/migrations`);
          out.missing!.push(COLLECTIONS[i]);
          return;
        }
        fail(r.error);
        (out[COLLECTIONS[i]] as unknown[]) = (r.data ?? []).map((row: { data: unknown }) => row.data);
      });
      return out;
    },
    async saveHousehold(h: Household) {
      const { error } = await db.from('households').update({
        name: h.name, timezone: h.timezone, week_starts_on: h.weekStartsOn, buffer_min: h.bufferMin,
      }).eq('id', householdId);
      fail(error);
    },
    async upsert(coll: CollectionName, item: AnyItem) {
      const { error } = await db.from(coll).upsert(
        { household_id: householdId, id: item.id, data: { ...item, householdId }, updated_at: new Date().toISOString() },
        { onConflict: 'household_id,id' },
      );
      fail(error);
    },
    async remove(coll: CollectionName, id: string) {
      const { error } = await db.from(coll).delete().eq('household_id', householdId).eq('id', id);
      fail(error);
    },
    async replaceAll(data: HouseData) {
      await this.saveHousehold({ ...data.household, id: householdId });
      for (const c of COLLECTIONS) {
        const del = await db.from(c).delete().eq('household_id', householdId);
        fail(del.error);
        const rows = ((data[c] ?? []) as unknown as AnyItem[]).map((item) => ({ household_id: householdId, id: item.id, data: { ...item, householdId } }));
        if (rows.length) {
          const ins = await db.from(c).insert(rows);
          fail(ins.error);
        }
      }
    },
    subscribe(onChange) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const ping = () => {
        clearTimeout(timer);
        timer = setTimeout(onChange, 300);
      };
      // Nombre único: si se vuelve a suscribir antes de cerrar el canal anterior, no choca con él.
      const ch = db.channel(`house-${householdId}-${Math.random().toString(36).slice(2, 10)}`);
      for (const t of [...COLLECTIONS, 'households']) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, ping);
      }
      ch.subscribe();
      return () => {
        clearTimeout(timer);
        db.removeChannel(ch);
      };
    },
  };
}

/** Casa del usuario: acepta la invitación si viene en la URL; si no, la primera casa a la que pertenece. */
export async function findHousehold(db: SupabaseClient, inviteToken: string | null): Promise<string | null> {
  if (inviteToken) {
    const { data, error } = await db.rpc('accept_invite', { invite_token: inviteToken });
    if (error) throw new Error(`La invitación no es válida o ha caducado (${error.message})`);
    return data as string;
  }
  const { data, error } = await db.from('household_users').select('household_id').limit(1);
  if (error) throw new Error(error.message);
  return data?.[0]?.household_id ?? null;
}

export async function createHousehold(db: SupabaseClient, name: string): Promise<string> {
  const { data, error } = await db.rpc('create_household', { house_name: name });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function createInvite(db: SupabaseClient, householdId: string): Promise<string> {
  const { data, error } = await db.rpc('create_invite', { target_household: householdId });
  if (error) throw new Error(error.message);
  return data as string;
}
