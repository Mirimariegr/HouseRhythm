import { useState } from 'react';
import { t } from '../i18n';
import type { HouseData, ScheduledBlock } from '../core/model';
import { fmt, isValidTime } from '../core/time';
import { Icon } from './icons';
import { clearLog, logBlock, logLabel, logOf } from './logs';

/** «¿Cómo fue?»: hecho, no se hizo o hecho a otra hora. Alimenta «Cómo va» y los ajustes del organizador. */
export function HowItWent({ data, b, compact, onDone }: { data: HouseData; b: ScheduledBlock; compact?: boolean; onDone?: () => void }) {
  const log = logOf(data, b);
  const [other, setOther] = useState(false);
  const [time, setTime] = useState(fmt(b.start));
  const done = () => onDone?.();

  if (log && !compact) {
    return (
      <section className="panel p-3 flex items-center justify-between gap-2">
        <span className="text-sm"><b>{t('¿Cómo fue?')}</b> {logLabel(log)}</span>
        <button className="text-sm underline" onClick={() => clearLog(b)}>{t('Cambiar')}</button>
      </section>
    );
  }
  const btn = compact ? 'btn !min-h-9 !px-2.5 text-sm' : 'btn !min-h-10 text-sm flex-1';
  return (
    <section className={compact ? '' : 'panel p-3'}>
      {!compact && <div className="font-bold text-sm mb-2">{t('¿Cómo fue?')}</div>}
      <div className="flex gap-1.5">
        <button className={`${btn} btn-soft`} onClick={() => { logBlock(data, b, 'done'); done(); }} aria-label={t('Hecho')}><Icon name="check" size={16} />{compact ? '' : ' Hecho'}</button>
        <button className={`${btn} btn-ghost`} onClick={() => { logBlock(data, b, 'skipped'); done(); }} aria-label={t('No se hizo')}><Icon name="x" size={16} />{compact ? '' : ' No se hizo'}</button>
        <button className={`${btn} btn-ghost`} onClick={() => setOther(!other)} aria-label={t('A otra hora')}><Icon name="clock" size={16} />{compact ? '' : t(' A otra hora')}</button>
      </div>
      {other && (
        <div className="flex gap-2 mt-2">
          <input type="time" className="field mono" value={time} onChange={(e) => setTime(e.target.value)} aria-label={t('Hora real')} />
          <button className="btn btn-primary" disabled={!isValidTime(time)} onClick={() => { logBlock(data, b, 'other_time', time); setOther(false); done(); }}>{t('Guardar')}</button>
        </div>
      )}
    </section>
  );
}
