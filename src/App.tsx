import { useMemo, useState } from 'react';
import type { HouseData, Member, ScheduledBlock, Template } from './core/model';
import { S } from './i18n';
import { useApp } from './store';
import { AgendaView, startOf } from './ui/AgendaView';
import { BlockSheet } from './ui/BlockSheet';
import { UiContext, useClock, useWeekPlan, type EntryRequest, type Tab, type Ui } from './ui/ctx';
import { EntrySheet } from './ui/EntryForm';
import { FamilyView, MemberSheet } from './ui/FamilyView';
import { NowView } from './ui/NowView';
import { AuthView, Onboarding } from './ui/Onboarding';
import { RulesView, TemplateSheet } from './ui/RulesView';
import { SettingsView } from './ui/SettingsView';

export function App() {
  const app = useApp();
  if (app.status === 'loading') return <Center>Cargando…</Center>;
  if (app.status === 'error') return <Center><p className="conflict font-semibold">{app.error}</p><button className="btn btn-ghost mt-4" onClick={() => location.reload()}>Reintentar</button></Center>;
  if (app.status === 'auth') return <AuthView />;
  if (app.status === 'onboarding' || !app.data) return <Onboarding />;
  return <Main data={app.data} meId={app.meId} saving={app.saving > 0} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return <main className="min-h-dvh flex flex-col items-center justify-center p-6 text-center">{children}</main>;
}

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'now', icon: '⏱️', label: S.nav.now },
  { id: 'agenda', icon: '📅', label: S.nav.agenda },
  { id: 'family', icon: '👨‍👩‍👧', label: S.nav.family },
  { id: 'rules', icon: '📋', label: S.nav.rules },
  { id: 'settings', icon: '⚙️', label: S.nav.settings },
];

function Main({ data, meId, saving }: { data: HouseData; meId: string | null; saving: boolean }) {
  const clock = useClock(data.household.timezone);
  const [tab, setTab] = useState<Tab>(() => (meId ? 'now' : 'agenda'));
  const [weekStart, setWeekStart] = useState(() => startOf(clock.date));
  const [date, setDate] = useState(clock.date);
  const [filter, setFilter] = useState<string>('all');
  const [entry, setEntry] = useState<EntryRequest | null>(null);
  const [block, setBlock] = useState<ScheduledBlock | null>(null);
  const [memberSheet, setMemberSheet] = useState<{ open: boolean; member?: Member }>({ open: false });
  const [templateSheet, setTemplateSheet] = useState<{ open: boolean; template?: Template }>({ open: false });

  const plan = useWeekPlan(data, weekStart, clock.date);
  const todayWeek = startOf(clock.date);
  const todayPlan = useWeekPlan(data, todayWeek, clock.date);

  const ui: Ui = useMemo(() => ({
    openEntry: (req) => setEntry(req),
    openBlock: (b) => setBlock(b),
    openMember: (m) => setMemberSheet({ open: true, member: m }),
    openTemplate: (t) => setTemplateSheet({ open: true, template: t }),
    goto: (t, d) => {
      setTab(t);
      if (d) {
        setDate(d);
        setWeekStart(startOf(d));
      }
    },
  }), []);

  // El bloque abierto se refresca con los datos nuevos (si sigue existiendo).
  const liveBlock = block && (plan.days.flatMap((d) => d.blocks).find((b) => b.id === block.id) ?? todayPlan.days.flatMap((d) => d.blocks).find((b) => b.id === block.id) ?? block);

  return (
    <UiContext.Provider value={ui}>
      <div className="min-h-dvh pb-28 max-w-xl mx-auto">
        <header className="sticky top-0 z-20 px-4 pt-3 pb-2 flex items-center gap-2 backdrop-blur" style={{ background: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}>
          <span className="text-xl">🏡</span>
          <h1 className="font-bold truncate">{data.household.name}</h1>
          {saving && <span className="text-xs muted ml-auto">Guardando…</span>}
        </header>
        <main className="px-4 pt-2">
          {tab === 'now' && <NowView data={data} plan={todayPlan} today={clock.date} nowMin={clock.min} meId={meId} />}
          {tab === 'agenda' && (
            <AgendaView data={data} plan={plan} weekStart={weekStart} setWeekStart={setWeekStart} date={date} setDate={setDate}
              today={clock.date} nowMin={clock.min} filter={filter} setFilter={setFilter} />
          )}
          {tab === 'family' && <FamilyView data={data} meId={meId} />}
          {tab === 'rules' && <RulesView data={data} />}
          {tab === 'settings' && <SettingsView data={data} />}
        </main>

        {(tab === 'now' || tab === 'agenda') && data.members.length > 0 && (
          <button
            className="fixed z-30 right-4 bottom-24 w-16 h-16 rounded-full btn-primary text-3xl shadow-lg"
            style={{ boxShadow: '0 6px 20px rgba(124,58,237,.45)' }}
            aria-label={S.add}
            onClick={() => setEntry({ date: tab === 'agenda' ? date : clock.date, memberId: tab === 'agenda' && filter !== 'all' ? filter : undefined })}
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
      <BlockSheet block={liveBlock} data={data} onClose={() => setBlock(null)} />
      <MemberSheet open={memberSheet.open} member={memberSheet.member} data={data} onClose={() => setMemberSheet({ open: false })} />
      <TemplateSheet open={templateSheet.open} template={templateSheet.template} data={data} onClose={() => setTemplateSheet({ open: false })} />
    </UiContext.Provider>
  );
}
