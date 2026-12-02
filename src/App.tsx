import { useMemo, useState } from 'react';
import type { HouseData, Member, ScheduledBlock, Template } from './core/model';
import { S } from './i18n';
import { lastSeen, markSeen, setMe, useApp } from './store';
import { AgendaView, startOf } from './ui/AgendaView';
import { BlockSheet } from './ui/BlockSheet';
import { Avatar, Segmented, Sheet } from './ui/controls';
import { UiContext, useClock, useWeekPlan, type EntryRequest, type Tab, type Ui } from './ui/ctx';
import { EntrySheet } from './ui/EntryForm';
import { FamilyView, MemberSheet } from './ui/FamilyView';
import { NewsSheet, newsFor } from './ui/News';
import { NowView } from './ui/NowView';
import { AuthView, ClaimView, Onboarding } from './ui/Onboarding';
import { RulesView, TemplateSheet } from './ui/RulesView';
import { SettingsView } from './ui/SettingsView';
import { ShopView } from './ui/ShopView';

export function App() {
  const app = useApp();
  if (app.status === 'loading') return <Center>Cargando…</Center>;
  if (app.status === 'error') return <Center><p className="conflict font-semibold">{app.error}</p><button className="btn btn-ghost mt-4" onClick={() => location.reload()}>Reintentar</button></Center>;
  if (app.status === 'auth') return <AuthView />;
  if (app.status === 'claim' && app.data) return <ClaimView data={app.data} />;
  if (app.status === 'onboarding' || !app.data) return <Onboarding />;
  return <Main data={app.data} meId={app.meId} saving={app.saving > 0} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return <main className="min-h-dvh flex flex-col items-center justify-center p-6 text-center">{children}</main>;
}

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'now', icon: '⏱️', label: S.nav.now },
  { id: 'agenda', icon: '📅', label: S.nav.agenda },
  { id: 'shop', icon: '🛒', label: S.nav.shop },
  { id: 'family', icon: '👨‍👩‍👧', label: S.nav.family },
  { id: 'more', icon: '☰', label: S.nav.more },
];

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
  const [more, setMore] = useState<'plans' | 'settings'>('plans');
  const [newsOpen, setNewsOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const mode = useApp().mode;
  const people = useMemo(() => data.members.filter((m) => m.kind === 'person').sort((a, b) => a.order - b.order), [data.members]);

  const plan = useWeekPlan(data, weekStart, clock.date);
  const todayPlan = useWeekPlan(data, startOf(clock.date), clock.date);
  const news = useMemo(() => (meId ? newsFor(data, meId, lastSeen(meId)) : []), [data, meId, newsOpen]);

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
    showMember: (id) => {
      setMemberSheet({ open: false });
      setFilter([id]);
      setTab('agenda');
    },
    goto: (t, d) => {
      setTab(t);
      if (d) {
        setDate(d);
        setWeekStart(startOf(d));
      }
    },
  }), []);

  const liveBlock = block && (plan.days.flatMap((d) => d.blocks).find((b) => b.id === block.id) ?? todayPlan.days.flatMap((d) => d.blocks).find((b) => b.id === block.id) ?? block);

  return (
    <UiContext.Provider value={ui}>
      <div className="min-h-dvh pb-28 max-w-xl mx-auto">
        <header className="sticky top-0 z-20 px-4 pt-3 pb-2 flex items-center gap-2 backdrop-blur" style={{ background: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}>
          <span className="text-xl">🏡</span>
          <h1 className="font-bold truncate">{data.household.name}</h1>
          <span className="ml-auto flex items-center gap-2">
            {saving && <span className="text-xs muted">Guardando…</span>}
            {mode === 'local' && people.length > 1 && (
              <button className="btn btn-ghost !min-h-10 !px-2 flex items-center gap-1" aria-label="Ver la app como otra persona" onClick={() => setSwitchOpen(true)}>
                <Avatar member={people.find((p) => p.id === meId)} size={26} /><span className="text-xs">▾</span>
              </button>
            )}
            {meId && (
              <button className="relative btn btn-ghost !min-h-10 !px-3" aria-label={`Novedades: ${news.length}`} onClick={() => setNewsOpen(true)}>
                🔔
                {news.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full text-[11px] font-bold text-white flex items-center justify-center" style={{ background: 'var(--conflict)' }}>{news.length}</span>
                )}
              </button>
            )}
          </span>
        </header>
        <main className="px-4 pt-2">
          {tab === 'now' && <NowView data={data} plan={todayPlan} today={clock.date} nowMin={clock.min} meId={meId} />}
          {tab === 'agenda' && (
            <AgendaView data={data} plan={plan} weekStart={weekStart} setWeekStart={setWeekStart} date={date} setDate={setDate}
              today={clock.date} nowMin={clock.min} filter={filter} setFilter={setFilter} meId={meId} />
          )}
          {tab === 'shop' && <ShopView data={data} listId={listId} setListId={setListId} meId={meId} />}
          {tab === 'family' && <FamilyView data={data} meId={meId} />}
          {tab === 'more' && (
            <>
              <Segmented value={more} onChange={setMore} options={[{ value: 'plans', label: '📋 Biblioteca y planes' }, { value: 'settings', label: '⚙️ Ajustes' }]} />
              {more === 'plans' ? <RulesView data={data} /> : <SettingsView data={data} />}
            </>
          )}
        </main>

        {(tab === 'now' || tab === 'agenda') && data.members.length > 0 && (
          <button
            className="fixed z-30 right-4 bottom-24 w-16 h-16 rounded-full btn-primary text-3xl shadow-lg"
            style={{ boxShadow: '0 6px 20px rgba(124,58,237,.45)', marginBottom: 'env(safe-area-inset-bottom)' }}
            aria-label={S.add}
            onClick={() => setEntry({ date: tab === 'agenda' ? date : clock.date, memberId: tab === 'agenda' && filter.length === 1 ? filter[0] : undefined })}
          >
            +
          </button>
        )}

        <nav className="fixed bottom-0 inset-x-0 z-30 border-t line" style={{ background: 'var(--card)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <div className="max-w-xl mx-auto grid grid-cols-5">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
                className="flex flex-col items-center gap-0.5 py-2 min-h-16 text-[11px] font-semibold"
                style={{ color: tab === t.id ? 'var(--color-brand)' : 'var(--muted)' }}>
                <span className="text-xl" style={{ filter: tab === t.id ? 'none' : 'grayscale(.6)' }}>{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      </div>

      <EntrySheet req={entry} data={data} defaultDate={date} onClose={() => setEntry(null)} />
      <BlockSheet block={liveBlock} data={data} meId={meId} onClose={() => setBlock(null)} />
      <MemberSheet open={memberSheet.open} member={memberSheet.member} data={data} onClose={() => setMemberSheet({ open: false })} />
      <TemplateSheet open={templateSheet.open} template={templateSheet.template} data={data} onClose={() => setTemplateSheet({ open: false })} />
      <Sheet open={switchOpen} onClose={() => setSwitchOpen(false)} title="Ver la app como…">
        <p className="text-sm muted mb-3">Solo en la versión de prueba: así ves lo que verá cada persona en su móvil, sus avisos 🔔 incluidos.</p>
        <div className="flex flex-col gap-2">
          {people.map((p) => (
            <button key={p.id} className="btn btn-ghost flex items-center gap-3 !justify-start" aria-pressed={p.id === meId}
              onClick={() => { setMe(p.id); setFilter([p.id]); setSwitchOpen(false); }}>
              <Avatar member={p} size={34} /> {p.name} {p.id === meId && <span className="text-xs muted">(ahora)</span>}
            </button>
          ))}
        </div>
      </Sheet>
      <NewsSheet open={newsOpen} data={data} news={news} onClose={() => { if (meId) markSeen(meId); setNewsOpen(false); }} />
    </UiContext.Provider>
  );
}
