import { Component, type ReactNode } from 'react';
import { t } from '../i18n';

/** Si algo falla al pintar, en vez de una pantalla en blanco se ve qué ha pasado y cómo seguir. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error(error, info.componentStack);
    (this as unknown as { stack?: string }).stack = info.componentStack ?? '';
  }
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    const stack = ((this as unknown as { stack?: string }).stack ?? '').trim().split('\n').slice(0, 6).join('\n');
    const reload = () => location.reload();
    const reset = async () => {
      try {
        for (const r of (await navigator.serviceWorker?.getRegistrations()) ?? []) await r.unregister();
        for (const k of (await caches?.keys()) ?? []) await caches.delete(k);
      } catch { /* */ }
      location.reload();
    };
    return (
      <main style={{ padding: 24, maxWidth: 520, margin: '0 auto', fontFamily: 'system-ui, sans-serif', color: '#3b2a22', background: '#fff7ee', minHeight: '100dvh' }}>
        <div style={{ fontSize: 48 }}>🏚️</div>
        <h1 style={{ fontSize: 24, fontWeight: 900, margin: '8px 0' }}>{t('Algo ha fallado')}</h1>
        <p style={{ fontSize: 16 }}>{t('No se ha borrado nada. Haz una captura de esta pantalla y mándala para arreglarlo.')}</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#fff', border: '1px solid #f0e2d3', borderRadius: 12, padding: 12, marginTop: 12 }}>{String(e.message || e)}{'\n'}{stack}</pre>
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <button onClick={reload} style={{ background: '#c95f43', color: '#fff', border: 0, borderRadius: 999, padding: '12px 20px', fontWeight: 800, fontSize: 16 }}>{t('Volver a cargar')}</button>
          <button onClick={reset} style={{ background: '#f3ebe2', color: '#3b2a22', border: 0, borderRadius: 999, padding: '12px 20px', fontWeight: 800, fontSize: 16 }}>{t('Cargar la versión nueva')}</button>
        </div>
      </main>
    );
  }
}
