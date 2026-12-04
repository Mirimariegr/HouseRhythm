import { useSyncExternalStore } from 'react';
import type { CollectionName, HouseData, Household, Member } from './core/model';
import { builtinProducts, builtinTemplates, defaultLists, newHousehold } from './core/library';
import { normalize, type AnyItem, type Repo } from './data/repo';
import { clearLocal, localRepo } from './data/localRepo';
import { hasSupabase, supabase } from './data/supabaseClient';
import { createHousehold, findHousehold, supabaseRepo } from './data/supabaseRepo';

export type Status = 'loading' | 'auth' | 'onboarding' | 'claim' | 'ready' | 'error';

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
  const meId = resolveMe(data, state.meId);
  // Con cuentas: si aún no tienes perfil en esta familia, eliges quién eres.
  const needsClaim = r.kind === 'supabase' && !data.members.some((m) => m.userId === state.userId);
  set({ status: needsClaim ? 'claim' : 'ready', data, meId });
  unsubscribe = r.subscribe(async () => {
    const fresh = await r.load();
    if (fresh) set({ data: fresh });
  });
}

/** Al unirse por invitación: «Soy Cristian» (perfil ya creado) o un perfil nuevo. */
export function claimMember(member: Member) {
  const m = { ...member, userId: state.userId };
  upsert<Member>('members', m);
  setMe(m.id);
  set({ status: 'ready' });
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

export interface NewHouse {
  name: string;
  me: Omit<Member, 'householdId' | 'order'>;
  others: Omit<Member, 'householdId' | 'order'>[];
}

/** Crea la familia: tu perfil, quienes dependen de ti y la biblioteca predefinida. */
export async function createHouse(input: NewHouse) {
  let r: Repo;
  let h: Household;
  if (supabase) {
    const hid = await createHousehold(supabase, input.name);
    r = supabaseRepo(supabase, hid);
    h = { ...newHousehold(input.name), id: hid };
  } else {
    r = localRepo();
    h = newHousehold(input.name);
  }
  const data = emptyHouse(h);
  data.members = [input.me, ...input.others].map((m, i) => ({ ...m, householdId: h.id, order: i, userId: i === 0 ? state.userId : undefined }));
  await r.replaceAll(data);
  setMe(input.me.id);
  await attach(r);
}

export function emptyHouse(h: Household): HouseData {
  return {
    household: h, members: [], templates: builtinTemplates(h.id), routines: [], exceptions: [], commitments: [], tasks: [],
    notes: [], lists: defaultLists(h.id), products: builtinProducts(h.id), trips: [], prices: [],
  };
}

/** Sustituye todos los datos (importar o cargar ejemplo) conservando la casa actual. */
export async function replaceAll(incoming: HouseData) {
  incoming = normalize(incoming);
  if (!repo) {
    if (supabase) {
      const hid = await createHousehold(supabase, incoming.household.name);
      repo = supabaseRepo(supabase, hid);
      incoming = { ...incoming, household: { ...incoming.household, id: hid } };
    } else {
      repo = localRepo();
    }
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
    notes: fix(incoming.notes),
    lists: fix(incoming.lists),
    products: fix(incoming.products),
    trips: fix(incoming.trips),
    prices: fix(incoming.prices),
  };
  await track(repo!.replaceAll(data));
  await attach(repo!);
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

const AUTHORED: CollectionName[] = ['commitments', 'routines', 'tasks', 'lists'];

export function upsert<T extends { id: string }>(coll: CollectionName, input: T) {
  if (!state.data) return;
  let item = input;
  if (AUTHORED.includes(coll) && state.meId) {
    const rec = item as unknown as { createdBy?: string };
    item = { ...item, createdBy: rec.createdBy ?? state.meId, updatedBy: state.meId, updatedAt: new Date().toISOString() };
  }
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

/** Última vez que este miembro miró sus novedades (en este dispositivo). */
export function lastSeen(meId: string): string {
  return safeGet(`houserhythm:seen:${meId}`) ?? '1970-01-01T00:00:00.000Z';
}
export function markSeen(meId: string) {
  safeSet(`houserhythm:seen:${meId}`, new Date().toISOString());
  set({});
}

/** Avisos ya aceptados («Entendido») por este miembro, en este dispositivo. */
export function dismissedFor(meId: string): Set<string> {
  try {
    return new Set(JSON.parse(safeGet(`houserhythm:dismissed:${meId}`) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
export function dismiss(meId: string, ids: string[]) {
  const all = dismissedFor(meId);
  ids.forEach((i) => all.add(i));
  safeSet(`houserhythm:dismissed:${meId}`, JSON.stringify([...all].slice(-500)));
  set({});
}
