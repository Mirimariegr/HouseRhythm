import type { CollectionName, HouseData, Household } from '../core/model';

export type AnyItem = { id: string } & Record<string, unknown>;

/** Dónde se guardan los datos. La interfaz no sabe si es el navegador o Supabase. */
export interface Repo {
  kind: 'local' | 'supabase';
  load(): Promise<HouseData | null>;
  saveHousehold(h: Household): Promise<void>;
  upsert(coll: CollectionName, item: AnyItem): Promise<void>;
  remove(coll: CollectionName, id: string): Promise<void>;
  replaceAll(data: HouseData): Promise<void>;
  /** Avisa cuando otra persona (u otra pestaña) cambia algo. Devuelve la función para dejar de escuchar. */
  subscribe(onChange: () => void): () => void;
}

export const COLLECTIONS: CollectionName[] = ['members', 'templates', 'routines', 'exceptions', 'commitments', 'tasks', 'notes', 'lists', 'products', 'trips', 'prices', 'logs', 'goals', 'foods', 'recipes', 'meals', 'body', 'chores', 'rewards'];

/** Rellena colecciones que falten (datos guardados con versiones anteriores). */
export function normalize(d: HouseData): HouseData {
  const out = { ...d } as HouseData;
  for (const c of COLLECTIONS) if (!Array.isArray(out[c])) (out as unknown as Record<string, unknown[]>)[c] = [];
  return out;
}
