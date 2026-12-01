import { useState } from 'react';
import type { HouseData } from '../core/model';
import { builtinTemplates } from '../core/library';
import { supabase } from '../data/supabaseClient';
import { createInvite } from '../data/supabaseRepo';
import { getState, replaceAll, resetLocal, saveHousehold, setMe, signOut, upsert, useApp } from '../store';
import { Field, MemberPicker } from './controls';
import { useMembers } from './ctx';

export async function loadExample() {
  const res = await fetch(`${import.meta.env.BASE_URL}examples/escenario-prueba.json`);
  if (!res.ok) throw new Error('No se ha podido cargar el ejemplo');
  const data = (await res.json()) as HouseData;
  // El ejemplo trae sus plantillas; se añade la biblioteca predefinida (sin repetir nombres).
  const names = new Set(data.templates.map((t) => t.name));
  data.templates = [...data.templates, ...builtinTemplates(data.household.id).filter((t) => !names.has(t.name))];
  await replaceAll(data);
}

export function SettingsView({ data }: { data: HouseData }) {
  const app = useApp();
  const { people } = useMembers(data);
  const [name, setName] = useState(data.household.name);
  const [invite, setInvite] = useState('');
  const h = data.household;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `houserhythm-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (f: File) => {
    try {
      const parsed = JSON.parse(await f.text()) as HouseData;
      if (!parsed.household || !Array.isArray(parsed.members)) throw new Error('El archivo no parece de HouseRhythm');
      if (confirm('Esto sustituye todos los datos de la casa. ¿Seguir?')) await replaceAll(parsed);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const makeInvite = async () => {
    try {
      const token = await createInvite(supabase!, h.id);
      setInvite(`${location.origin}${location.pathname}?invite=${token}`);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const linkMe = () => {
    const me = data.members.find((m) => m.id === app.meId);
    if (me && app.userId) upsert('members', { ...me, userId: app.userId });
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="card p-4">
        <h2 className="font-bold mb-3">🏠 Casa</h2>
        <Field label="Nombre">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && saveHousehold({ ...h, name: name.trim() })} />
        </Field>
        <Field label="Margen entre tareas (min)" hint="Minutos libres alrededor de las tareas flexibles para cambiar de actividad sin prisas.">
          <div className="flex gap-2">
            {[0, 5, 10, 15].map((m) => (
              <button key={m} className="chip" aria-pressed={h.bufferMin === m} onClick={() => saveHousehold({ ...h, bufferMin: m })}>{m}</button>
            ))}
          </div>
        </Field>
        <Field label="Zona horaria">
          <input className="field" value={h.timezone} onChange={(e) => saveHousehold({ ...h, timezone: e.target.value })} />
        </Field>
      </section>

      <section className="card p-4">
        <h2 className="font-bold mb-3">📱 Este móvil es de…</h2>
        <MemberPicker members={people} value={app.meId ?? undefined} onChange={(id) => setMe(id ?? null)} />
      </section>

      {app.mode === 'supabase' ? (
        <section className="card p-4">
          <h2 className="font-bold mb-1">👥 Cuenta y familia</h2>
          <p className="text-sm muted mb-3">Has entrado como {app.userEmail}. Todos los de la casa ven los mismos datos y los cambios llegan solos.</p>
          {app.meId && !data.members.find((m) => m.id === app.meId)?.userId && (
            <button className="btn btn-ghost w-full mb-2" onClick={linkMe}>Vincular mi cuenta a mi miembro</button>
          )}
          <button className="btn btn-primary w-full" onClick={makeInvite}>Crear enlace de invitación</button>
          {invite && (
            <div className="mt-3">
              <input className="field text-xs" readOnly value={invite} onFocus={(e) => e.target.select()} />
              <div className="flex gap-2 mt-2">
                <button className="btn btn-ghost flex-1" onClick={() => navigator.clipboard?.writeText(invite)}>Copiar</button>
                {'share' in navigator && <button className="btn btn-ghost flex-1" onClick={() => navigator.share({ title: 'HouseRhythm', text: `Únete a ${h.name}`, url: invite }).catch(() => {})}>Compartir</button>}
              </div>
              <p className="text-xs muted mt-1">Caduca en 14 días.</p>
            </div>
          )}
          <button className="btn btn-ghost w-full mt-3" onClick={() => void signOut()}>Cerrar sesión</button>
        </section>
      ) : (
        <section className="card p-4">
          <h2 className="font-bold mb-1">💾 Modo de prueba</h2>
          <p className="text-sm muted">Los datos se guardan solo en este navegador. Para compartir la casa entre móviles hay que conectar Supabase (ver README).</p>
        </section>
      )}

      <section className="card p-4 flex flex-col gap-2">
        <h2 className="font-bold mb-1">🗂️ Datos</h2>
        <button className="btn btn-ghost" onClick={exportJson}>Descargar copia (JSON)</button>
        <label className="btn btn-ghost text-center cursor-pointer">
          Importar copia
          <input type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </label>
        <button className="btn btn-ghost" onClick={() => confirm('Se sustituyen los datos por el escenario de ejemplo. ¿Seguir?') && loadExample().catch((e) => alert(e.message))}>Cargar escenario de ejemplo</button>
        {getState().mode === 'local' && (
          <button className="btn btn-danger" onClick={() => confirm('¿Borrar todos los datos de este navegador?') && resetLocal()}>Empezar de cero</button>
        )}
      </section>
    </div>
  );
}
