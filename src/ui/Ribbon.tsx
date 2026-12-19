import type { DayPlan, Member, ScheduledBlock } from '../core/model';
import { t } from '../i18n';
import { fmt } from '../core/time';
import { Avatar } from './controls';

const FROM = 5 * 60;
const TO = 24 * 60;
const SPAN = TO - FROM;
const TICKS = [6, 9, 12, 15, 18, 21];

const pct = (m: number) => `${((Math.min(Math.max(m, FROM), TO) - FROM) / SPAN) * 100}%`;
const width = (b: ScheduledBlock) => `${((Math.min(b.end, TO) - Math.max(b.start, FROM)) / SPAN) * 100}%`;

/** Cinta del día: una fila por miembro de 05:00 a 24:00. */
export function Ribbon({ day, members, nowMin, onOpen }: { day: DayPlan; members: Member[]; nowMin?: number; onOpen: (b: ScheduledBlock) => void }) {
  return (
    <div className="card p-3">
      <div className="relative ml-10 h-4 text-[10px] muted">
        {TICKS.map((h) => (
          <span key={h} className="absolute -translate-x-1/2" style={{ left: pct(h * 60) }}>{h}</span>
        ))}
      </div>
      <div className="flex flex-col gap-2 mt-1">
        {members.map((m) => {
          const own = day.blocks.filter((b) => b.memberId === m.id && b.end > FROM);
          const caring = day.blocks.filter((b) => b.caregiverId === m.id && b.memberId !== m.id && b.end > FROM);
          return (
            <div key={m.id} className="flex items-center gap-2">
              <Avatar member={m} size={32} />
              <div className="relative flex-1 h-9 rounded-lg overflow-hidden" style={{ background: 'var(--line)' }}>
                {TICKS.map((h) => (
                  <span key={h} className="absolute top-0 bottom-0 w-px opacity-40" style={{ left: pct(h * 60), background: 'var(--muted)' }} />
                ))}
                {caring.map((b) => (
                  <button
                    key={`c-${b.id}`}
                    title={`${fmt(b.start)}–${fmt(b.end)} ${b.title}`}
                    onClick={() => onOpen(b)}
                    className="absolute top-1 bottom-1 rounded care-stripes"
                    style={{ left: pct(b.start), width: width(b), background: m.color, opacity: 0.45 }}
                  />
                ))}
                {own.map((b) => (
                  <button
                    key={b.id}
                    title={`${fmt(b.start)}–${fmt(b.end)} ${b.title}`}
                    onClick={() => onOpen(b)}
                    className="absolute top-1 bottom-1 rounded"
                    style={{
                      left: pct(b.start),
                      width: width(b),
                      background: b.severity === 'conflict' ? 'var(--conflict)' : m.color,
                      opacity: b.level === 'travel' ? 0.6 : b.level === 'flexible' ? 0.8 : 1,
                      outline: b.severity === 'conflict' ? '2px solid var(--conflict)' : undefined,
                    }}
                  />
                ))}
                {nowMin !== undefined && nowMin >= FROM && (
                  <span className="absolute top-0 bottom-0 w-0.5 bg-red-500" style={{ left: pct(nowMin) }} aria-label={t('ahora')} />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs muted mt-3">{t('Color lleno: lo suyo. Rayado y más claro: a quién acompaña.')}</p>
    </div>
  );
}
