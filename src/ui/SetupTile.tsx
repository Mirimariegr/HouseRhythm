import { t } from '../i18n';
import { Icon } from './icons';
import { setupUnfinished } from './SetupGuide';

/** Volver a la puesta en marcha cuando se quiera (también si se dejó a medias). */
export function SetupTile({ onClick }: { onClick: () => void }) {
  const pending = setupUnfinished();
  return (
    <button className="rounded-[1.4rem] p-4 text-left flex items-center gap-3" style={{ background: 'var(--brand-soft)' }} onClick={onClick}>
      <span className="text-3xl">🧭</span>
      <span className="flex-1 min-w-0">
        <span className="block font-extrabold">{pending ? t('Seguir configurando') : t('Configurar desde el inicio')}</span>
        <span className="block text-sm">{pending ? t('La dejaste a medias. Sigue donde lo dejaste.') : t('Tareas de casa, semana tipo y cuándo organizáis la semana. 3 pasos, a toques.')}</span>
      </span>
      <Icon name="right" size={18} />
    </button>
  );
}
