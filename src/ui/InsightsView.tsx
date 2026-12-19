import { useMemo, useState } from 'react';
import type { HouseData } from '../core/model';
import { computeInsights } from '../core/insights';
import { shortDate, t } from '../i18n';
import { Avatar, Segmented } from './controls';
import { useMembers, useUi } from './ctx';
import { Icon } from './icons';

/** Cómo va: qué se cumple, qué se salta, qué se hace a otra hora y cómo se reparte el trabajo. */
export function InsightsView({ data, today }: { data: HouseData; today: string }) {
  const ui = useUi();
  const { byId } = useMembers(data);
  const [days, setDays] = useState<'7' | '28'>('28');
  const ins = useMemo(() => computeInsights(data, today, Number(days)), [data, today, days]);
  const maxCare = Math.max(1, ...ins.people.map((p) => p.careMinutes));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="eyebrow">{t('Del ')}{shortDate(ins.from)}{t(' al ')}{shortDate(ins.to)}</div>
          <h2 className="text-2xl font-bold">{t('Cómo va')}</h2>
        </div>
        <div className="w-40"><Segmented value={days} onChange={setDays} options={[{ value: '7', label: t('7 días') }, { value: '28', label: '4 semanas' }]} /></div>
      </div>

      {ins.logged === 0 ? (
        <div className="panel p-5">
          <p className="display text-lg font-semibold mb-1">{t('Todavía no hay datos')}</p>
          <p className="text-sm muted">{t('Cuando algo termine, marca en «Ahora» o en su ficha si se hizo, no se hizo o se hizo a otra hora. Con unos días de registros, aquí verás qué conviene ajustar.')}</p>
        </div>
      ) : (
        <>
          <section className="card p-4">
            <h3 className="font-bold mb-2">{t('Lo que hemos visto')}</h3>
            {ins.highlights.length === 0 ? (
              <p className="text-sm muted">{t('Todo va según lo previsto. Sigue registrando y aquí aparecerán los cambios que convengan.')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {ins.highlights.map((h) => <li key={h} className="text-[15px] flex gap-2"><span style={{ color: 'var(--sun)' }}>●</span><span>{h}</span></li>)}
              </ul>
            )}
            <button className="btn btn-primary w-full mt-4" onClick={() => ui.openOrganizer(t('Revisa cómo va (los registros y los cambios de estas semanas) y propón ajustes de horario.'))}>
              <Icon name="chat" size={18} /> {t('Pedir ajustes al organizador')}
            </button>
          </section>

          <section className="card p-4">
            <h3 className="font-bold mb-3">{t('Reparto entre personas')}</h3>
            <div className="flex flex-col gap-3">
              {ins.people.map((p) => (
                <div key={p.id} className="flex items-center gap-2">
                  {byId.get(p.id) && <Avatar member={byId.get(p.id)} size={28} />}
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-sm"><b>{p.name}</b><span className="muted">{p.done}{t(' hechas · ')}{p.skipped}{t(' sin hacer')}</span></div>
                    <div className="h-2 rounded-full mt-1 overflow-hidden" style={{ background: 'var(--bg-deep)' }}>
                      <div className="h-full rounded-full" style={{ width: `${(p.careMinutes / maxCare) * 100}%`, background: byId.get(p.id)?.color }} />
                    </div>
                    <div className="text-xs muted mt-0.5">{Math.round(p.careMinutes / 60 * 10) / 10}{t(' h acompañando')}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="card p-4">
            <h3 className="font-bold mb-2">{t('Por actividad')}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs muted"><th className="py-1 font-semibold">{t('Actividad')}</th><th className="py-1 font-semibold text-right">{t('Hecho')}</th><th className="py-1 font-semibold text-right">{t('Sin hacer')}</th><th className="py-1 font-semibold text-right">{t('Hora real')}</th></tr></thead>
                <tbody>
                  {ins.activities.slice(0, 15).map((a) => (
                    <tr key={a.sourceId} className="border-t line">
                      <td className="py-1.5 pr-2">{a.title}<span className="block text-[11px] muted mono">{a.plannedStart}</span></td>
                      <td className="py-1.5 text-right mono">{a.done + a.otherTime}/{a.total}</td>
                      <td className="py-1.5 text-right mono" style={{ color: a.skipped ? 'var(--conflict)' : undefined }}>{a.skipped}</td>
                      <td className="py-1.5 text-right mono">{a.avgActual ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {ins.moved.length > 0 && (
            <section className="card p-4">
              <h3 className="font-bold mb-2">{t('Lo que más se cambia')}</h3>
              <ul className="flex flex-col gap-1 text-sm">
                {ins.moved.slice(0, 6).map((m) => <li key={m.sourceId} className="flex justify-between"><span>{m.title}</span><span className="mono muted">{m.count} {m.count === 1 ? 'vez' : 'veces'}</span></li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
