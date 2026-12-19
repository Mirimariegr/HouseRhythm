import { useState } from 'react';
import type { HouseData } from '../core/model';
import { t } from '../i18n';
import { deleteMyAccount, MissingDeleteFunction } from '../store';
import { Sheet } from './controls';
import deleteSql from '../../supabase/migrations/0009_borrar_cuenta.sql?raw';

/** «Borrar mi cuenta»: explica qué pasa con la casa, pide confirmación escrita y lo hace. */
export function DeleteAccount({ data, userId, email }: { data: HouseData; userId?: string; email?: string }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = data.members.filter((m) => m.userId && m.userId !== userId);
  const WORD = t('BORRAR');
  const ok = word.trim().toUpperCase() === WORD;

  const run = async () => {
    setBusy(true); setError(null);
    try { await deleteMyAccount(); }
    catch (e) {
      if (e instanceof MissingDeleteFunction) setMissing(true);
      else setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <button className="w-full text-sm font-semibold underline mt-4" style={{ color: 'var(--conflict)' }} onClick={() => setOpen(true)}>{t('Borrar mi cuenta')}</button>
      <Sheet open={open} onClose={() => { if (!busy) { setOpen(false); setWord(''); setError(null); } }} title={t('Borrar mi cuenta')}>
        {missing ? (
          <div className="flex flex-col gap-3">
            <p className="rounded-xl p-3 text-sm warn-bg">{t('Falta un paso en el servidor (solo una vez). Quien gestiona la app tiene que hacerlo:')}</p>
            <ol className="text-sm list-decimal pl-5 flex flex-col gap-1">
              <li>{t('Copia el código con el botón.')}</li>
              <li>{t('En Supabase: SQL Editor → New query → pégalo → Run.')}</li>
              <li>{t('Vuelve aquí e inténtalo otra vez.')}</li>
            </ol>
            <div className="flex gap-2">
              <button className="btn btn-primary flex-1" onClick={() => { void navigator.clipboard?.writeText(deleteSql).then(() => setCopied(true)); }}>{copied ? t('¡Copiado!') : t('Copiar el código')}</button>
              <button className="btn btn-ghost flex-1" onClick={() => setMissing(false)}>{t('Volver')}</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm">{t('Se borra la cuenta {email} y ya no podrás entrar con ella. No se puede deshacer.', { email: email ?? '' })}</p>
            <div className="rounded-xl p-3 text-sm" style={{ background: 'var(--brand-soft)' }}>
              {others.length > 0 ? (
                <>
                  <b>{t('La casa «{name}» sigue para los demás', { name: data.household.name })}</b>
                  <span className="block mt-1">{t('{names} seguirán usándola. Tu ficha y lo que creaste se quedan en la casa, pero sin cuenta. Si quieres que desaparezca tu ficha, bórrala antes en Familia.', { names: others.map((m) => m.name).join(', ') })}</span>
                </>
              ) : (
                <>
                  <b>{t('Se borra también la casa «{name}»', { name: data.household.name })}</b>
                  <span className="block mt-1">{t('Eres la única persona con cuenta, así que se borra todo: familia, agenda, tareas de casa, listas y premios. Si quieres guardar una copia, descárgala antes en Ajustes → Datos.')}</span>
                </>
              )}
            </div>
            <label className="text-sm font-semibold" htmlFor="del-word">{t('Para confirmar, escribe {word}', { word: WORD })}</label>
            <input id="del-word" className="field" autoComplete="off" autoCapitalize="characters" value={word} onChange={(e) => setWord(e.target.value)} placeholder={WORD} />
            {error && <p className="text-sm" style={{ color: 'var(--conflict)' }}>{error}</p>}
            <button className="btn btn-danger w-full" style={ok ? { background: 'var(--conflict)', color: '#fff', borderColor: 'var(--conflict)' } : undefined} disabled={!ok || busy} onClick={() => void run()}>{busy ? t('Borrando…') : t('Borrar mi cuenta para siempre')}</button>
            <button className="btn btn-ghost w-full" disabled={busy} onClick={() => { setOpen(false); setWord(''); }}>{t('Cancelar')}</button>
          </div>
        )}
      </Sheet>
    </>
  );
}
