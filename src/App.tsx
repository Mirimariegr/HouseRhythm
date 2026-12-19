import { useEffect, useMemo, useRef, useState } from 'react';
import { handOverProblem, isRepeating, moveBlock, type Scope } from './core/moveBlock';
import { addDays, fmt } from './core/time';
import { remindersFor } from './core/reminders';
import { syncReminders } from './data/push';
import { dayLabel, t as tx } from './i18n';
import type { HouseData, Member, ScheduledBlock, Template } from './core/model';
import { S } from './i18n';
import { dismiss, dismissedFor, hideToast, setMe, showToast, upsert, useApp } from './store';
import { AgendaView, startOf } from './ui/AgendaView';
import { BlockSheet } from './ui/BlockSheet';
import { FocusOverlay } from './ui/Focus';
import { useFeatures } from './ui/features';
import { Avatar, Sheet } from './ui/controls';
import { Icon, Logo } from './ui/icons';
import { Tour } from './ui/Tour';
import { OrganizerSheet } from './ui/Organizer';
import { SetupGuide, setupPending } from './ui/SetupGuide';
import { SetupTile } from './ui/SetupTile';
import { AbsenceSheet } from './ui/Absence';
import { UiContext, useClock, useWeekPlan, useWide, type EntryRequest, type Tab, type Ui } from './ui/ctx';
import { EntrySheet } from './ui/EntryForm';
import { FamilyView, MemberSheet } from './ui/FamilyView';
import { NewsSheet, newsFor } from './ui/News';
import { NowView } from './ui/NowView';
import { AuthView, ClaimView, Onboarding, SetPasswordView } from './ui/Onboarding';
import { RulesView, TemplateSheet } from './ui/RulesView';
import { SettingsView } from './ui/SettingsView';
import { ShopView } from './ui/ShopView';
import { ChoreSheet, ChoresView } from './ui/ChoresView';
import { PlanWeekSheet } from './ui/PlanWeek';
import { t } from './i18n';
import { Celebration } from './ui/Celebrate';
import { TasksView } from './ui/TasksView';
import { InsightsView } from './ui/InsightsView';
import { TripSheet } from './ui/TripSheet';

export function App() {
  const app = useApp();
  if (app.status === 'loading') return <Center>{t('Cargando…')}</Center>;
  if (app.status === 'error') return <Center><p className="conflict font-semibold">{app.error}</p><button className="btn btn-ghost mt-4" onClick={() => location.reload()}>{t('Reintentar')}</button></Center>;
  if (app.status === 'auth') return <AuthView />;
  if (app.status === 'setPassword') return <SetPasswordView email={app.userEmail} recovering={app.recovering} />;
  if (app.status === 'claim' && app.data) return <ClaimView data={app.data} />;
  if (app.status === 'onboarding' || !app.data) return <Onboarding />;
  return <Main data={app.data} meId={app.meId} saving={app.saving > 0} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return <main className="min-h-dvh flex flex-col items-center justify-center p-6 text-center">{children}</main>;
}

type More = 'menu' | 'insights' | 'plans' | 'family' | 'settings';
const SIDE: { id: Tab; icon: string; label: string; more?: More; hint?: string }[] = [
  { id: 'now', icon: 'now', label: S.nav.now },
  { id: 'agenda', icon: 'calendar', label: S.nav.agenda },
  { id: 'casa', icon: 'home', label: tx('Casa') },
  { id: 'tasks', icon: 'tasks', label: tx('Tareas con hora'), hint: tx('Lo puntual que va en la agenda: médico, papeleo, recados…') },
  { id: 'more', icon: 'family', label: tx('Familia'), more: 'family', hint: tx('Quién vive en casa, invitar, ausencias.') },
  { id: 'more', icon: 'book', label: tx('Semana tipo'), more: 'plans', hint: tx('Trabajo, cole, paseos: lo que se repite cada semana.') },
  { id: 'more', icon: 'star', label: tx('Cómo va'), more: 'insights', hint: tx('Lo que se ha hecho y cuánto tiempo lleva cada cosa.') },
  { id: 'shop', icon: 'cart', label: tx('Listas por tienda'), hint: tx('Compras con precios por tienda (avanzado).') },
  { id: 'more', icon: 'settings', label: tx('Ajustes'), more: 'settings', hint: tx('Avisos, funciones, tema y cuenta.') },
];

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'now', icon: 'now', label: S.nav.now },
  { id: 'agenda', icon: 'calendar', label: S.nav.agenda },
  { id: 'casa', icon: 'home', label: tx('Casa') },
  { id: 'more', icon: 'menu', label: S.nav.more },
];
const inMore = (t: Tab) => t === 'more' || t === 'tasks' || t === 'shop';

function Main({ data, meId, saving }: { data: HouseData; meId: string | null; saving: boolean }) {
  const clock = useClock(data.household.timezone);
  const [tab, setTab] = useState<Tab>(() => (meId ? 'now' : 'agenda'));
  const [weekStart, setWeekStart] = useState(() => startOf(clock.date));
  const [date, setDate] = useState(clock.date);
  const [filter, setFilter] = useState<string[]>(() => (meId ? [meId] : []));
  const [entry, setEntry] = useState<EntryRequest | null>(null);
  const [block, setBlock] = useState<ScheduledBlock | null>(null);
  const [memberSheet, setMemberSheet] = useState<{ open: boolean; member?: Member }>({ open: false });
  const [templateSheet, setTemplateSheet] = useState<{ open: boolean; template?: Template }>({ open: false });
  const [listId, setListId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(() => !!meId && setupPending());
  const [more, setMore] = useState<More>('menu');
  const wide = useWide();
  const [newsOpen, setNewsOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [orgOpen, setOrgOpen] = useState(false);
  const [orgInitial, setOrgInitial] = useState<string | undefined>();
  const [chooser, setChooser] = useState(false);
  const [absence, setAbsence] = useState<{ open: boolean; memberId?: string }>({ open: false });
  const [orgWeek, setOrgWeek] = useState<string | undefined>();
  const [orgLabel, setOrgLabel] = useState<string | undefined>();
  const [orgAdd, setOrgAdd] = useState(false);
  const [tripId, setTripId] = useState<string | null>(null);
  const [planWeek, setPlanWeek] = useState(false);
  const [choreNew, setChoreNew] = useState(false);
  const [addAsk, setAddAsk] = useState(false);
  const [pendingMove, setPendingMove] = useState<{ b: ScheduledBlock; date: string; start: number; end?: number; toDoer?: string } | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const applyMove = (b: ScheduledBlock, date: string, start: number, scope: Scope, end?: number, toDoer?: string) => {
    if (toDoer) {
      const why = handOverProblem(dataRef.current, b, toDoer, scope);
      if (why) return showToast(why);
    }
    for (const c of moveBlock(dataRef.current, b, date, start, scope, end, toDoer)) upsert(c.coll, c.item);
    const name = toDoer && dataRef.current.members.find((m) => m.id === toDoer)?.name;
    if (name && (b.caregiverId ?? b.memberId) !== toDoer) showToast(`«${b.title}» lo hace ${name}${scope === 'all' ? ' a partir de ahora' : ''}`);
  };
  // «Añadir»: directo al organizador, con «Añadirlo yo» y «Marcar ausencia» a un toque.
  const [addReq, setAddReq] = useState<EntryRequest | undefined>();
  const openAdd = (req?: EntryRequest) => {
    setAddReq(req);
    setOrgInitial(undefined);
    setOrgWeek(undefined);
    setOrgLabel(undefined);
    setOrgAdd(true);
    setOrgOpen(true);
  };
  const openManual = () => {
    setOrgOpen(false);
    setChooser(false);
    if (data.members.length === 0) return setMemberSheet({ open: true });
    setEntry(addReq ?? { date: tab === 'agenda' ? date : clock.date, memberId: tab === 'agenda' && filter.length === 1 ? filter[0] : undefined });
  };
  const mode = useApp().mode;
  const people = useMemo(() => data.members.filter((m) => m.kind === 'person').sort((a, b) => a.order - b.order), [data.members]);

  const plan = useWeekPlan(data, weekStart, clock.date);
  const todayPlan = useWeekPlan(data, startOf(clock.date), clock.date);
  const orgPlan = useWeekPlan(data, orgWeek ?? startOf(clock.date), clock.date);
  const nextPlan = useWeekPlan(data, addDays(startOf(clock.date), 7), clock.date);
  // Avisos en el móvil: la app calcula los de las próximas horas y el servidor los envía.
  useEffect(() => {
    if (mode !== 'supabase' || !data.members.some((m) => m.userId)) return;
    const t = setTimeout(() => {
      const days = [...todayPlan.days, ...nextPlan.days].filter((d) => d.date >= clock.date);
      void syncReminders(data.household.id, remindersFor(data, days, new Date()));
    }, 4000);
    return () => clearTimeout(t);
  }, [todayPlan, nextPlan, mode, data, clock.date]);
  const appState = useApp();
  const toast = appState.toast;
  const features = useFeatures();
  const news = useMemo(() => (meId ? newsFor(data, meId, dismissedFor(meId)) : []), [data, meId, appState]);

  const ui: Ui = useMemo(() => ({
    openEntry: (req) => setEntry(req),
    openBlock: (b) => setBlock(b),
    openMember: (m) => setMemberSheet({ open: true, member: m }),
    openTemplate: (t) => setTemplateSheet({ open: true, template: t }),
    openList: (id) => {
      setBlock(null);
      setListId(id);
      setTab('shop');
    },
    requestMove: (b, date, start, end, toDoer) => {
      if (toDoer && (b.caregiverId ?? b.memberId) === toDoer) toDoer = undefined;
      if (toDoer) { const why = handOverProblem(dataRef.current, b, toDoer, 'all'); if (why) return showToast(why); }
      if (isRepeating(dataRef.current, b)) setPendingMove({ b, date, start, end, toDoer });
      else applyMove(b, date, start, 'one', end, toDoer);
    },
    openTrip: (id) => {
      setBlock(null);
      setTripId(id);
    },
    openSetup: () => setSetupOpen(true),
    openPlanWeek: () => setPlanWeek(true),
    openChore: () => setChoreNew(true),
    openAbsence: (id) => { setChooser(false); setAbsence({ open: true, memberId: id }); },
    openAdd: (req) => openAdd(req),
    openOrganizer: (message, ws, label) => {
      setOrgAdd(false);
      setOrgWeek(ws);
      setOrgLabel(label);
      setOrgInitial(message);
      setOrgOpen(true);
    },
    showMember: (id) => {
      setMemberSheet({ open: false });
      setFilter([id]);
      setTab('agenda');
    },
    goto: (t, d) => {
      if (t === 'family' || t === 'settings') {
        setTab('more');
        setMore(t);
        return;
      }
      setTab(t);
      if (d) {
        setDate(d);
        setWeekStart(startOf(d));
      }
    },
  }), []);
  // Desde el aviso del domingo: abrir el organizador con la semana que viene.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.has('organizar') && !q.has('casa')) return;
    if (q.has('organizar')) setPlanWeek(true);
    if (q.has('casa')) setTab('casa');
    q.delete('organizar');
    q.delete('casa');
    window.history.replaceState(null, '', window.location.pathname + (q.toString() ? `?${q}` : '') + window.location.hash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const liveBlock = block && (plan.days.flatMap((d) => d.blocks).find((b) => b.id === block.id) ?? todayPlan.days.flatMap((d) => d.blocks).find((b) => b.id === block.id) ?? block);

  return (
    <UiContext.Provider value={ui}>
      <div className="lg:flex min-h-dvh">
      <aside className="hidden lg:flex flex-col gap-1 w-60 shrink-0 sticky top-0 h-dvh border-r line px-3 py-5" style={{ background: 'var(--card)' }}>
        <div className="flex items-center gap-2.5 px-2 mb-5">
          <Logo size={32} />
          <span className="font-bold truncate">{data.household.name}</span>
        </div>
        <button className="btn btn-primary mb-2" onClick={() => setAddAsk(true)}><Icon name="plus" size={18} /> {S.add}</button>
        <button className="btn btn-soft mb-4" onClick={() => { setOrgInitial(undefined); setOrgOpen(true); }}><Icon name="chat" size={18} /> {t('Organizador')}</button>
        {SIDE.filter((x) => (features.shop || x.id !== 'shop') && (features.insights || x.more !== 'insights')).map((t) => {
          const on = t.more ? tab === 'more' && more === t.more : tab === t.id;
          return (
            <button key={t.label} data-tour={t.more ? undefined : `nav-${t.id}`} aria-current={on ? 'page' : undefined}
              onClick={() => { setTab(t.id); if (t.more) setMore(t.more); }}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold text-left"
              style={{ background: on ? 'var(--brand-soft)' : 'transparent', color: on ? 'var(--brand)' : 'var(--ink)' }}>
              <Icon name={t.icon} size={20} /> {t.label}
            </button>
          );
        })}
        {meId && (
          <div className="mt-auto flex items-center gap-2.5 px-2 pt-4 border-t line">
            <Avatar member={data.members.find((m) => m.id === meId)} size={32} />
            <span className="text-sm font-semibold truncate">{data.members.find((m) => m.id === meId)?.name}</span>
          </div>
        )}
      </aside>
      <div className="flex-1 min-w-0 min-h-dvh pb-28 lg:pb-10 max-w-xl lg:max-w-none mx-auto lg:mx-0">
        <header className="sticky z-20 pt-3 pb-2 flex items-center gap-2.5 backdrop-blur" style={{ top: 'env(safe-area-inset-top, 0px)', background: 'color-mix(in srgb, var(--bg) 90%, transparent)', paddingLeft: 'var(--gutter)', paddingRight: 'var(--gutter)' }}>
          <span className="lg:hidden"><Logo size={30} /></span>
          <h1 className="text-lg font-bold truncate lg:hidden">{data.household.name}</h1>
          <h1 className="hidden lg:block text-xl font-bold truncate">{SIDE.find((t) => (t.more ? tab === 'more' && more === t.more : tab === t.id))?.label}</h1>
          <span className="ml-auto flex items-center gap-2">
            {saving && <span className="text-xs muted">{t('Guardando…')}</span>}
            {mode === 'local' && people.length > 1 && (
              <button className="h-10 pl-1 pr-2 rounded-full panel flex items-center gap-1" aria-label={t('Ver la app como otra persona')} onClick={() => setSwitchOpen(true)}>
                <Avatar member={people.find((p) => p.id === meId)} size={30} /><Icon name="down" size={14} />
              </button>
            )}
            <button data-tour="organizer" className="lg:hidden h-10 pl-2.5 pr-3 rounded-full flex items-center gap-1.5 text-sm font-semibold" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }} aria-label={t('Organizador')} onClick={() => { setOrgInitial(undefined); setOrgOpen(true); }}>
              <Icon name="chat" size={18} /> <span className="hidden min-[360px]:inline">{t('Organizar')}</span>
            </button>
            {meId && (
              <button data-tour="bell" className="relative w-10 h-10 rounded-full panel flex items-center justify-center" aria-label={`Novedades: ${news.length}`} onClick={() => setNewsOpen(true)}>
                <Icon name="bell" size={20} />
                {news.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full text-[11px] font-bold flex items-center justify-center" style={{ background: 'var(--sun)', color: 'var(--on-sun)', boxShadow: '0 0 0 2px var(--bg)' }}>{news.length}</span>
                )}
              </button>
            )}
          </span>
        </header>
        <main className={`pt-2 ${tab === 'agenda' ? '' : 'lg:max-w-6xl'}`} style={{ paddingLeft: 'max(var(--gutter), env(safe-area-inset-left))', paddingRight: 'max(var(--gutter), env(safe-area-inset-right))' }}>
          {tab === 'now' && <NowView data={data} plan={todayPlan} today={clock.date} nowMin={clock.min} meId={meId} news={news} onDismiss={(ids) => meId && dismiss(meId, ids)} />}
          {tab === 'agenda' && (
            <AgendaView data={data} plan={plan} weekStart={weekStart} setWeekStart={setWeekStart} date={date} setDate={setDate}
              today={clock.date} nowMin={clock.min} filter={filter} setFilter={setFilter} meId={meId} />
          )}
          {tab === 'casa' && <ChoresView data={data} today={clock.date} meId={meId} />}
          {(tab === 'shop' || tab === 'tasks' || (tab === 'more' && more !== 'menu')) && (
            <button className="lg:hidden flex items-center gap-1 text-sm font-bold mb-3 -ml-1" style={{ color: 'var(--brand)' }} onClick={() => { setTab('more'); setMore('menu'); }}>
              <Icon name="left" size={18} /> {t('Más')}
            </button>
          )}
          {tab === 'shop' && <ShopView data={data} listId={listId} setListId={setListId} meId={meId} today={clock.date} />}
          {tab === 'tasks' && <TasksView data={data} today={clock.date} meId={meId} />}
          {tab === 'more' && (more === 'menu'
            ? <MoreMenu features={features} onSetup={() => setSetupOpen(true)} onPick={(t) => { setTab(t.id); if (t.more) setMore(t.more); }} />
            : more === 'insights' ? <InsightsView data={data} today={clock.date} /> : more === 'plans' ? <RulesView data={data} /> : more === 'family' ? <FamilyView data={data} meId={meId} /> : <SettingsView data={data} />)}
        </main>

        {(tab === 'now' || tab === 'agenda' || tab === 'tasks' || tab === 'casa') && (
          <button
            data-tour="fab"
            className="lg:hidden fixed z-30 w-[3.75rem] h-[3.75rem] rounded-[1.3rem] flex items-center justify-center"
            style={{ right: 'max(16px, env(safe-area-inset-right))', bottom: 'calc(5.6rem + env(safe-area-inset-bottom))', background: 'var(--brand)', color: 'var(--on-brand)', boxShadow: '0 8px 24px color-mix(in srgb, var(--brand) 40%, transparent)' }}
            aria-label={S.add}
            onClick={() => (tab === 'agenda' || tab === 'tasks' ? openAdd() : tab === 'casa' ? setChoreNew(true) : setAddAsk(true))}
          >
            <Icon name="plus" size={28} strokeWidth={2.2} />
          </button>
        )}

        {toast && (
          <div className="fixed z-40 inset-x-0 flex justify-center pointer-events-none" style={{ bottom: wide ? '1.5rem' : 'calc(5.2rem + env(safe-area-inset-bottom))' }} role="status">
            <div className="pointer-events-auto sheet-in mx-4 max-w-md w-full flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: 'var(--ink)', color: 'var(--bg)', boxShadow: '0 10px 30px rgba(0,0,0,.25)' }}>
              <span className="flex-1 text-sm">{toast.text}</span>
              {toast.undo && <button className="font-bold text-sm" style={{ color: 'var(--sun)' }} onClick={toast.undo}>{t('Deshacer')}</button>}
              <button className="opacity-70" aria-label={t('Cerrar aviso')} onClick={hideToast}><Icon name="x" size={16} /></button>
            </div>
          </div>
        )}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t line" style={{ background: 'var(--card)', paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}>
          <div className="max-w-xl mx-auto grid grid-cols-4 px-1">
            {TABS.map((t) => {
              const on = t.id === 'more' ? inMore(tab) : tab === t.id;
              return (
                <button key={t.id} data-tour={`nav-${t.id}`} onClick={() => { setTab(t.id); if (t.id === 'more') setMore('menu'); }} aria-current={on ? 'page' : undefined}
                  className="flex flex-col items-center gap-1 pt-2 pb-2.5 min-h-16 text-[11px] font-semibold"
                  style={{ color: on ? 'var(--ink)' : 'var(--muted)' }}>
                  <span className="w-14 h-8 rounded-full flex items-center justify-center transition-colors" style={{ background: on ? 'var(--brand-soft)' : 'transparent', color: on ? 'var(--brand)' : undefined }}>
                    <Icon name={t.icon} size={22} strokeWidth={on ? 2.1 : 1.8} />
                  </span>
                  {t.label}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      </div>

      <EntrySheet req={entry} data={data} defaultDate={date} onClose={() => setEntry(null)} />
      <FocusOverlay data={data} plan={todayPlan} />
      <Celebration />
      <PlanWeekSheet open={planWeek} onClose={() => setPlanWeek(false)} data={data} today={clock.date} />
      <ChoreSheet open={choreNew} data={data} today={clock.date} meId={meId} onClose={() => setChoreNew(false)} />
      <Sheet open={addAsk} onClose={() => setAddAsk(false)} title={t('¿Qué quieres añadir?')}>
        <div className="flex flex-col gap-3">
          <button className="card p-4 text-left flex items-start gap-3" onClick={() => { setAddAsk(false); openAdd(); }}>
            <span className="blob w-12 h-12 text-2xl" style={{ background: 'var(--brand-soft)' }}>📅</span>
            <span className="min-w-0">
              <span className="block font-extrabold text-[17px]">{t('Algo con hora')}</span>
              <span className="block text-sm muted mt-0.5">{t('Va a la Agenda: médico, trabajo, una cita, recoger a alguien…')}</span>
            </span>
          </button>
          <button className="card p-4 text-left flex items-start gap-3" onClick={() => { setAddAsk(false); setChoreNew(true); }}>
            <span className="blob w-12 h-12 text-2xl" style={{ background: 'var(--sage-soft)' }}>🏠</span>
            <span className="min-w-0">
              <span className="block font-extrabold text-[17px]">{t('Una tarea de casa')}</span>
              <span className="block text-sm muted mt-0.5">{t('Va a Casa, sin hora: lavadora, basura, la compra… Da ⭐.')}</span>
            </span>
          </button>
        </div>
      </Sheet>
      <BlockSheet block={liveBlock} data={data} meId={meId} onClose={() => setBlock(null)} />
      <MemberSheet open={memberSheet.open} member={memberSheet.member} data={data} onClose={() => setMemberSheet({ open: false })} />
      <TemplateSheet open={templateSheet.open} template={templateSheet.template} data={data} onClose={() => setTemplateSheet({ open: false })} />
      {(meId || people.length === 0) && <Tour goto={setTab} />}
      <Sheet open={chooser} onClose={() => setChooser(false)} title={t('Añadir a la agenda')}>
        <div className="flex flex-col gap-3">
          <button className="card p-4 text-left flex items-start gap-3" onClick={() => { setChooser(false); setOrgOpen(true); }}>
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}><Icon name="chat" size={22} /></span>
            <span className="min-w-0">
              <span className="block font-bold text-[17px]">{t('Pedírselo al organizador')}</span>
              <span className="block text-sm muted mt-0.5">{t('Escríbelo como lo dirías: «el jueves tengo médico a las 10 y va Cristian». Te propone bloques y tú eliges cuáles añadir.')}</span>
            </span>
          </button>
          <button className="card p-4 text-left flex items-start gap-3" onClick={() => { setChooser(false); setAbsence({ open: true }); }}>
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-xl" style={{ background: 'var(--sun-soft)' }}>✈️</span>
            <span className="min-w-0">
              <span className="block font-bold text-[17px]">{t('Marcar una ausencia')}</span>
              <span className="block text-sm muted mt-0.5">{t('Viaje, residencia, enfermedad… Te digo qué queda sin cubrir y lo repartimos.')}</span>
            </span>
          </button>
          <button className="card p-4 text-left flex items-start gap-3" onClick={openManual}>
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: 'var(--bg-deep)' }}><Icon name="edit" size={22} /></span>
            <span className="min-w-0">
              <span className="block font-bold text-[17px]">{t('Añadirlo yo')}</span>
              <span className="block text-sm muted mt-0.5">{data.members.length === 0 ? tx('Primero añade a alguien de la familia.') : tx('Elige de la biblioteca (trabajo, paseo, cocinar…) o rellénalo a mano.')}</span>
            </span>
          </button>
        </div>
      </Sheet>
      <Sheet open={!!pendingMove} onClose={() => setPendingMove(null)} title={t('¿Cambiar solo este día?')}>
        {pendingMove && (
          <div className="flex flex-col gap-3">
            <p className="text-[15px]">
              <b>{pendingMove.b.icon} {pendingMove.b.title}</b> {t('se repite.')}{' '}
              {(pendingMove.date !== pendingMove.b.date || pendingMove.start !== pendingMove.b.start) && <>{t('Lo pasas de')} <b className="first-letter:uppercase">{dayLabel(pendingMove.b.date)} {fmt(pendingMove.b.start)}</b> a <b>{dayLabel(pendingMove.date)} {fmt(pendingMove.start)}</b>. </>}
              {pendingMove.toDoer && <>{t('Lo hará')} <b>{data.members.find((m) => m.id === pendingMove.toDoer)?.name}</b>.</>}
            </p>
            <button className="btn btn-primary" onClick={() => { applyMove(pendingMove.b, pendingMove.date, pendingMove.start, 'one', pendingMove.end, pendingMove.toDoer); setPendingMove(null); }}>{t('Solo este día')}</button>
            <button className="btn btn-ghost" onClick={() => { applyMove(pendingMove.b, pendingMove.date, pendingMove.start, 'all', pendingMove.end, pendingMove.toDoer); setPendingMove(null); }}>{pendingMove.toDoer ? tx('Todos los días') : tx('Todos los días (cambiar el horario fijo)')}</button>
            <button className="text-sm underline muted" onClick={() => setPendingMove(null)}>{t('Cancelar')}</button>
          </div>
        )}
      </Sheet>
      <TripSheet tripId={tripId} data={data} today={clock.date} meId={meId} onClose={() => setTripId(null)} />
      <SetupGuide open={setupOpen} onClose={() => setSetupOpen(false)} data={data} plan={todayPlan} today={clock.date} nowMin={clock.min} meId={meId} />
      <AbsenceSheet open={absence.open} memberId={absence.memberId} onClose={() => setAbsence({ open: false })} data={data} today={clock.date} />
      <OrganizerSheet open={orgOpen} initial={orgInitial} initialLabel={orgLabel} onManual={orgAdd ? openManual : undefined} onClose={() => { setOrgOpen(false); setOrgAdd(false); setOrgInitial(undefined); setOrgWeek(undefined); }} data={data} plan={orgWeek ? orgPlan : tab === 'agenda' ? plan : todayPlan} today={clock.date} nowMin={clock.min} meId={meId} />
      <Sheet open={switchOpen} onClose={() => setSwitchOpen(false)} title={t('Ver la app como…')}>
        <p className="text-sm muted mb-3">{t('Solo en la versión de prueba: así ves lo que verá cada persona en su móvil, sus avisos 🔔 incluidos.')}</p>
        <div className="flex flex-col gap-2">
          {people.map((p) => (
            <button key={p.id} className="btn btn-ghost flex items-center gap-3 !justify-start" aria-pressed={p.id === meId}
              onClick={() => { setMe(p.id); setFilter([p.id]); setSwitchOpen(false); }}>
              <Avatar member={p} size={34} /> {p.name} {p.id === meId && <span className="text-xs muted">(ahora)</span>}
            </button>
          ))}
        </div>
      </Sheet>
      <NewsSheet open={newsOpen} data={data} news={news} onDismiss={(ids) => meId && dismiss(meId, ids)} onClose={() => setNewsOpen(false)} />
    </UiContext.Provider>
  );
}

/** «Más»: un menú corto, cada cosa con una línea que dice para qué sirve. */
function MoreMenu({ features, onPick, onSetup }: { features: { shop: boolean; insights: boolean }; onPick: (t: (typeof SIDE)[number]) => void; onSetup: () => void }) {
  const items = SIDE.filter((x) => x.hint && (features.shop || x.id !== 'shop') && (features.insights || x.more !== 'insights'));
  return (
    <div className="flex flex-col gap-4">
    <SetupTile onClick={onSetup} />
    <ul className="card divide-y line">
      {items.map((t) => (
        <li key={t.label}>
          <button className="w-full flex items-center gap-3 p-4 text-left line" onClick={() => onPick(t)}>
            <span className="blob w-11 h-11" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}><Icon name={t.icon} size={22} /></span>
            <span className="flex-1 min-w-0">
              <span className="block font-bold">{t.label}</span>
              <span className="block text-sm muted">{t.hint}</span>
            </span>
            <Icon name="right" size={18} />
          </button>
        </li>
      ))}
    </ul>
    </div>
  );
}
