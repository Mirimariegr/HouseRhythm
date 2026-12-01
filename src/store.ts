import { useSyncExternalStore } from 'react';
import type { CollectionName, HouseData, Household } from './core/model';
import { builtinTemplates, newHousehold } from './core/library';
import type { AnyItem, Repo } from './data/repo';
import { clearLocal, localRepo } from './data/localRepo';
import { hasSupabase, supabase } from './data/supabaseClient';
import { createHousehold, findHousehold, supabaseRepo } from './data/supabaseRepo';

export type Status = 'loading' | 'auth' | 'onboarding' | 'ready' | 'error';

export interface AppState {
  status: Status;
  mode: 'local' | 'supabase';
  data: HouseData | null;
  error?: string;
  userEmail?: string;
  userId?: string;
  /** Miembro que usa este dispositivo. */
  meId: string | null;
  saving: number;
}

const ME_KEY = 'houserhythm:me';
const safeGet = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const safeSet = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento */
  }
};

let state: AppState = { status: 'loading', mode: hasSupabase ? 'supabase' : 'local', data: null, meId: safeGet(ME_KEY), saving: 0 };
let repo: Repo | null = null;
let unsubscribe: (() => void) | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useApp(): AppState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export const getState = () => state;

async function attach(r: Repo) {
  repo = r;
  unsubscribe?.();
  const data = await r.load();
  if (!data || !data.household) {
    set({ status: 'onboarding', data: null });
    return;
  }
  set({ status: 'ready', data, meId: resolveMe(data, state.meId) });
  unsubscribe = r.subscribe(async () => {
    const fresh = await r.load();
    if (fresh) set({ data: fresh });
  });
}

function resolveMe(data: HouseData, meId: string | null): string | null {
  if (meId && data.members.some((m) => m.id === meId)) return meId;
  const linked = state.userId && data.members.find((m) => m.userId === state.userId);
  return linked ? linked.id : null;
}

export async function init() {
  try {
    if (!supabase) {
      await attach(localRepo());
      return;
    }
    const { data } = await supabase.auth.getSession();
    supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && state.status === 'auth' && session) void afterLogin(session.user.id, session.user.email);
      if (event === 'SIGNED_OUT') set({ status: 'auth', data: null, userId: undefined, userEmail: undefined });
    });
    if (!data.session) {
      set({ status: 'auth' });
      return;
    }
    await afterLogin(data.session.user.id, data.session.user.email);
  } catch (e) {
    set({ status: 'error', error: (e as Error).message });
  }
}

async function afterLogin(userId: string, email?: string) {
  set({ userId, userEmail: email, status: 'loading' });
  try {
    const params = new URLSearchParams(location.search);
    const invite = params.get('invite');
    const hid = await findHousehold(supabase!, invite);
    if (invite) {
      params.delete('invite');
      history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
    }
    if (!hid) {
      set({ status: 'onboarding' });
      return;
    }
    await attach(supabaseRepo(supabase!, hid));
  } catch (e) {
    set({ status: 'error', error: (e as Error).message });
  }
}

/** Crea una casa vacía con la biblioteca de actividades predefinidas. */
export async function createHouse(name: string) {
  if (supabase) {
    const hid = await createHousehold(supabase, name);
    const r = supabaseRepo(supabase, hid);
    const h: Household = { ...newHousehold(name), id: hid };
    await r.replaceAll(emptyHouse(h));
    await attach(r);
  } else {
    const r = localRepo();
    await r.replaceAll(emptyHouse(newHousehold(name)));
    await attach(r);
  }
}

function emptyHouse(h: Household): HouseData {
  return { household: h, members: [], templates: builtinTemplates(h.id), routines: [], exceptions: [], commitments: [], tasks: [] };
}

/** Sustituye todos los datos (importar o cargar ejemplo) conservando la casa actual. */
export async function replaceAll(incoming: HouseData) {
  if (!repo) {
    await createHouse(incoming.household.name);
  }
  const hid = state.data?.household.id ?? incoming.household.id;
  const fix = <T extends { householdId: string }>(list: T[]) => list.map((x) => ({ ...x, householdId: hid }));
  const data: HouseData = {
    household: { ...incoming.household, id: hid },
    members: fix(incoming.members),
    templates: fix(incoming.templates),
    routines: fix(incoming.routines),
    exceptions: fix(incoming.exceptions),
    commitments: fix(incoming.commitments),
    tasks: fix(incoming.tasks),
  };
  await track(repo!.replaceAll(data));
  set({ data, status: 'ready', meId: resolveMe(data, state.meId) });
}

async function track<T>(p: Promise<T>): Promise<T> {
  set({ saving: state.saving + 1 });
  try {
    return await p;
  } catch (e) {
    alert(`No se ha podido guardar: ${(e as Error).message}`);
    if (repo) {
      const fresh = await repo.load();
      if (fresh) set({ data: fresh });
    }
    throw e;
  } finally {
    set({ saving: state.saving - 1 });
  }
}

export function upsert<T extends { id: string }>(coll: CollectionName, item: T) {
  if (!state.data) return;
  const list = state.data[coll] as unknown as T[];
  const i = list.findIndex((x) => x.id === item.id);
  const next = i >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
  set({ data: { ...state.data, [coll]: next } });
  void track(repo!.upsert(coll, item as unknown as AnyItem)).catch(() => {});
}

export function remove(coll: CollectionName, id: string) {
  if (!state.data) return;
  const list = state.data[coll] as unknown as { id: string }[];
  set({ data: { ...state.data, [coll]: list.filter((x) => x.id !== id) } });
  void track(repo!.remove(coll, id)).catch(() => {});
}

export function saveHousehold(h: Household) {
  if (!state.data) return;
  set({ data: { ...state.data, household: h } });
  void track(repo!.saveHousehold(h)).catch(() => {});
}

export function setMe(id: string | null) {
  safeSet(ME_KEY, id);
  set({ meId: id });
}

export async function resetLocal() {
  clearLocal();
  unsubscribe?.();
  repo = null;
  set({ status: 'onboarding', data: null });
}

export async function signOut() {
  await supabase?.auth.signOut();
}
