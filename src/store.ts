import { useSyncExternalStore } from 'react';
import { t } from './i18n';
import type { CollectionName, HouseData, Household, Member, Task } from './core/model';
import { applyPendingFor } from './core/pending';
import { repairTimes } from './core/repair';
import { builtinProducts, builtinTemplates, defaultLists, newHousehold } from './core/library';
import { normalize, type AnyItem, type Repo } from './data/repo';
import { clearLocal, localRepo } from './data/localRepo';
import { hasSupabase, supabase } from './data/supabaseClient';
import { starterFeatures } from './ui/features';
import { createHousehold, findHousehold, supabaseRepo } from './data/supabaseRepo';

export type Status = 'loading' | 'auth' | 'setPassword' | 'onboarding' | 'claim' | 'ready' | 'error';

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
  /** Cambiando la contraseña desde el enlace de recuperación. */
  recovering?: boolean;
  /** Aviso temporal (con «Deshacer» si se puede). */
  toast?: { id: number; text: string; undo?: () => void };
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

let attachSeq = 0;

/** Carga y, si hay horas estropeadas, las arregla (y guarda el arreglo) para no dejar la app en blanco. */
async function loadSafe(r: Repo): Promise<HouseData | null> {
  const raw = await r.load();
  if (!raw) return raw;
  const { data, fixed } = repairTimes(raw);
  for (const f of fixed) void r.upsert(f.coll, f.item as unknown as AnyItem).catch(() => {});
  return data;
}

async function attach(r: Repo) {
  // Al entrar pueden llegar dos avisos de sesión casi a la vez: solo cuenta el último.
  const seq = ++attachSeq;
  repo = r;
  unsubscribe?.();
  unsubscribe = null;
  const data = await loadSafe(r);
  if (seq !== attachSeq) return;
  if (!data || !data.household) {
    set({ status: 'onboarding', data: null });
    return;
  }
  const meId = resolveMe(data, state.meId);
  // Con cuentas: si aún no tienes perfil en esta familia, eliges quién eres.
  const needsClaim = r.kind === 'supabase' && !data.members.some((m) => m.userId === state.userId);
  set({ status: needsClaim ? 'claim' : 'ready', data, meId });
  (unsubscribe as (() => void) | null)?.(); // por si otro attach se suscribió mientras cargaba
  unsubscribe = r.subscribe(async () => {
    const fresh = await loadSafe(r);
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
    const resetting = new URLSearchParams(location.search).has('reset');
    supabase.auth.onAuthStateChange((event, session) => {
      // Enlace de «he olvidado la contraseña»: pedir una nueva.
      if (event === 'PASSWORD_RECOVERY' && session) {
        set({ status: 'setPassword', userId: session.user.id, userEmail: session.user.email, recovering: true });
        return;
      }
      if (event === 'SIGNED_IN' && state.status === 'auth' && session) void afterLogin(session.user.id, session.user.email, hasPassword(session.user));
      if (event === 'SIGNED_OUT') set({ status: 'auth', data: null, userId: undefined, userEmail: undefined });
    });
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      set({ status: 'auth' });
      return;
    }
    // Viene del enlace de «he olvidado la contraseña»: pedir una nueva.
    if (resetting || location.hash.includes('type=recovery') || state.status === 'setPassword') {
      set({ status: 'setPassword', userId: data.session.user.id, userEmail: data.session.user.email, recovering: true });
      return;
    }
    await afterLogin(data.session.user.id, data.session.user.email, hasPassword(data.session.user));
  } catch (e) {
    set({ status: 'error', error: (e as Error).message });
  }
}

/** ¿Esta cuenta ya tiene contraseña? (lo guardamos en los metadatos al crearla o al entrar con ella) */
function hasPassword(user: { user_metadata?: Record<string, unknown> }): boolean {
  return user.user_metadata?.has_password === true;
}

async function afterLogin(userId: string, email?: string, withPassword = true) {
  set({ userId, userEmail: email, status: 'loading' });
  // Quien entró sin contraseña (enlace por correo o invitación) crea una antes de seguir.
  if (!withPassword) {
    set({ status: 'setPassword', recovering: false });
    return;
  }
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
  starterFeatures();
  setMe(input.me.id);
  await attach(r);
}

export function emptyHouse(h: Household): HouseData {
  return {
    household: h, members: [], templates: builtinTemplates(h.id), routines: [], exceptions: [], commitments: [], tasks: [],
    notes: [], lists: defaultLists(h.id), products: builtinProducts(h.id), trips: [], prices: [], logs: [], goals: [], foods: [], recipes: [], meals: [], body: [], chores: [], rewards: [],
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
    logs: fix(incoming.logs),
    goals: fix(incoming.goals ?? []),
    foods: fix(incoming.foods ?? []),
    recipes: fix(incoming.recipes ?? []),
    meals: fix(incoming.meals ?? []),
    body: fix(incoming.body ?? []),
    chores: fix(incoming.chores ?? []),
    rewards: fix(incoming.rewards ?? []),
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
      const fresh = await loadSafe(repo);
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
  if (coll === 'tasks' && state.mode === 'supabase') item = applyPendingFor(item as unknown as Task, state.data, state.meId) as unknown as T;
  if (AUTHORED.includes(coll) && state.meId) {
    const rec = item as unknown as { createdBy?: string };
    item = { ...item, createdBy: rec.createdBy ?? state.meId, updatedBy: state.meId, updatedAt: new Date().toISOString() };
  }
  const list = (state.data[coll] ?? []) as unknown as T[];
  const i = list.findIndex((x) => x.id === item.id);
  const next = i >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
  set({ data: { ...state.data, [coll]: next } });
  void track(repo!.upsert(coll, item as unknown as AnyItem)).catch(() => {});
}

export function remove(coll: CollectionName, id: string) {
  if (!state.data) return;
  const list = (state.data[coll] ?? []) as unknown as { id: string }[];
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

/** El SQL que crea la función para borrar la cuenta aún no se ha ejecutado en Supabase. */
export class MissingDeleteFunction extends Error {}

/**
 * Borra la cuenta de quien ha entrado (solo la suya). Si era la última persona de la casa, se borra la casa entera.
 * Después limpia este dispositivo: avisos, datos guardados y sesión. El idioma se conserva.
 */
export async function deleteMyAccount(): Promise<void> {
  if (!supabase) throw new Error('Sin conexión con el servidor');
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  } catch { /* sin avisos en este móvil */ }
  const { error } = await supabase.rpc('delete_my_account');
  if (error) {
    if (error.code === 'PGRST202' || /delete_my_account/.test(error.message)) throw new MissingDeleteFunction(error.message);
    throw new Error(error.message);
  }
  await supabase.auth.signOut().catch(() => undefined);
  try {
    for (const k of Object.keys(localStorage)) if ((k.startsWith('houserhythm:') && k !== 'houserhythm:lang') || k.startsWith('sb-')) localStorage.removeItem(k);
  } catch { /* sin almacenamiento */ }
  location.replace(location.pathname);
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

/* ---------- Cuenta con contraseña ---------- */

export async function signInWithPassword(email: string, password: string) {
  const { data, error } = await supabase!.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message.includes('Invalid login') ? t('Email o contraseña incorrectos.') : error.message.includes('not confirmed') ? t('Confirma primero tu email: te enviamos un correo al crear la cuenta.') : error.message);
  if (!hasPassword(data.user)) await supabase!.auth.updateUser({ data: { has_password: true } });
  await afterLogin(data.user.id, data.user.email, true);
}

/** Crea la cuenta. Devuelve true si hay que confirmar el email antes de entrar. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase!.auth.signUp({ email, password, options: { data: { has_password: true }, emailRedirectTo: location.href } });
  if (error) throw new Error(error.message.includes('already registered') ? t('Ya hay una cuenta con ese email. Entra con tu contraseña o pide un enlace.') : error.message);
  if (data.session) {
    await afterLogin(data.session.user.id, data.session.user.email, true);
    return false;
  }
  return true;
}

export async function sendResetLink(email: string) {
  const { error } = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}?reset=1` });
  if (error) throw new Error(error.message);
}

export async function sendMagicLink(email: string) {
  const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo: location.href } });
  if (error) throw new Error(error.message);
}

/** Guarda la contraseña y sigue entrando en la app. */
export async function setPassword(password: string) {
  const { data, error } = await supabase!.auth.updateUser({ password, data: { has_password: true } });
  if (error) throw new Error(error.message.includes('different from the old') ? t('La nueva contraseña tiene que ser distinta de la anterior.') : error.message);
  if (location.hash.includes('type=recovery') || location.search.includes('reset=1')) {
    const params = new URLSearchParams(location.search);
    params.delete('reset');
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
  }
  if (state.status === 'setPassword') await afterLogin(data.user.id, data.user.email, true);
}

/* ---------- Avisos y borrar con «Deshacer» ---------- */

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(text: string, undo?: () => void) {
  clearTimeout(toastTimer);
  const id = Date.now();
  set({ toast: { id, text, undo } });
  toastTimer = setTimeout(() => { if (state.toast?.id === id) set({ toast: undefined }); }, 7000);
}
export function hideToast() {
  clearTimeout(toastTimer);
  set({ toast: undefined });
}

/** Borra varias cosas a la vez y ofrece «Deshacer» durante unos segundos. */
export function removeMany(entries: { coll: CollectionName; id: string }[], label: string) {
  if (!state.data) return;
  const snapshot = entries
    .map((e) => ({ coll: e.coll, item: ((state.data![e.coll] ?? []) as unknown as { id: string }[]).find((x) => x.id === e.id) }))
    .filter((x): x is { coll: CollectionName; item: { id: string } } => !!x.item);
  snapshot.forEach((x) => remove(x.coll, x.item.id));
  if (snapshot.length) showToast(label, () => { snapshot.forEach((x) => upsert(x.coll, x.item)); hideToast(); });
}
