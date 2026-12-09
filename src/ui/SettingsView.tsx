import { useState } from 'react';
import type { HouseData } from '../core/model';
import { builtinProducts, builtinTemplates } from '../core/library';
import { getState, replaceAll, resetLocal, saveHousehold, setMe, signOut, upsert, useApp } from '../store';
import { ConfirmButton, Field, MemberPicker, Sheet, Toggle } from './controls';
import { FEATURE_INFO, setFeature, useFeatures, type Features } from './features';
import { AvisosCard } from './Avisos';
import { replayTour } from './Tour';
import { SetPasswordView } from './Onboarding';
import { useMembers, useUi } from './ctx';

export async function loadExample() {
  const res = await fetch(`${import.meta.env.BASE_URL}examples/escenario-prueba.json`);
  if (!res.ok) throw new Error('No se ha podido cargar el ejemplo');
  const data = (await res.json()) as HouseData;
  // El ejemplo trae sus plantillas; se añade la biblioteca predefinida (sin repetir nombres).
  const names = new Set(data.templates.map((t) => t.name));
  data.templates = [...data.templates, ...builtinTemplates(data.household.id).filter((t) => !names.has(t.name))];
  if (!data.products?.length) data.products = builtinProducts(data.household.id);
  await replaceAll(data);
}

export function SettingsView({ data }: { data: HouseData }) {
  const ui = useUi();
  const app = useApp();
  const { people } = useMembers(data);
  const [name, setName] = useState(data.household.name);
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
      await replaceAll(parsed);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const features = useFeatures();
  const [tips, setTips] = useState<keyof Features | null>(null);
  const linkMe = () => {
    const me = data.members.find((m) => m.id === app.meId);
    if (me && app.userId) upsert('members', { ...me, userId: app.userId });
  };

  return (
    <div className="flex flex-col gap-4">
      <button className="rounded-[1.4rem] p-4 text-left flex items-center gap-3" style={{ background: 'var(--brand-soft)' }} onClick={() => ui.openSetup()}>
        <span className="text-2xl">🧭</span>
        <span className="flex-1"><span className="block font-bold">Puesta en marcha guiada</span><span className="block text-sm">Tu rutina, tareas, invitar adultos, peques y «sin asignar», paso a paso.</span></span>
      </button>
      {app.mode === 'supabase' && <AvisosCard data={data} me={data.members.find((m) => m.id === app.meId)} />}
      <section className="card p-4">
        <h2 className="text-lg font-bold mb-1">Funciones</h2>
        <p className="text-sm muted mb-3">Apaga lo que no uses y la app enseñará menos cosas. No se borra nada: si lo vuelves a encender, todo sigue ahí. Solo afecta a este móvil u ordenador.</p>
        <div className="flex flex-col gap-3">
          {FEATURE_INFO.map((f) => (
            <Toggle key={f.key} checked={features[f.key]} onChange={(on) => { setFeature(f.key, on); if (on) setTips(f.key); }} label={f.label} hint={f.hint} />
          ))}
        </div>
      </section>
      <FeatureTips feature={tips} onClose={() => setTips(null)} />
      <section className="card p-4">
        <h2 className="text-lg font-bold mb-3">Casa</h2>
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
        <h2 className="text-lg font-bold mb-3">Este móvil es de…</h2>
        <MemberPicker members={people} value={app.meId ?? undefined} onChange={(id) => setMe(id ?? null)} />
      </section>

      {app.mode === 'supabase' ? (
        <section className="card p-4">
          <h2 className="text-lg font-bold mb-1">Cuenta</h2>
          <p className="text-sm muted mb-3">Has entrado como {app.userEmail}. Todos los de la casa ven los mismos datos y los cambios llegan solos.</p>
          {app.meId && !data.members.find((m) => m.id === app.meId)?.userId && (
            <button className="btn btn-ghost w-full mb-2" onClick={linkMe}>Vincular mi cuenta a mi miembro</button>
          )}
          <p className="text-sm muted">Para invitar a alguien, ve a la pestaña Familia.</p>
          <details className="mt-3">
            <summary className="btn btn-ghost w-full cursor-pointer list-none">Cambiar la contraseña</summary>
            <div className="pt-3"><SetPasswordView email={app.userEmail} inline /></div>
          </details>
          <button className="btn btn-ghost w-full mt-3" onClick={() => void signOut()}>Cerrar sesión</button>
        </section>
      ) : (
        <section className="card p-4">
          <h2 className="text-lg font-bold mb-1">Modo de prueba</h2>
          <p className="text-sm muted">Los datos se guardan solo en este navegador. Para compartir la casa entre móviles hay que conectar Supabase (ver README).</p>
        </section>
      )}

      <section className="card p-4 flex flex-col gap-2">
        <h2 className="text-lg font-bold mb-1">Datos</h2>
        <button className="btn btn-ghost" onClick={replayTour}>Ver el tour de bienvenida otra vez</button>
        <button className="btn btn-ghost" onClick={exportJson}>Descargar copia (JSON)</button>
        <label className="btn btn-ghost text-center cursor-pointer">
          Importar copia (sustituye los datos)
          <input type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </label>
        <ConfirmButton className="btn btn-ghost" confirmLabel="Sustituye tus datos. ¿Seguro?" onConfirm={() => void loadExample().catch((e) => alert(e.message))}>Cargar escenario de ejemplo</ConfirmButton>
        {getState().mode === 'local' && (
          <ConfirmButton confirmLabel="Se borra todo. ¿Seguro?" onConfirm={() => void resetLocal()}>Empezar de cero</ConfirmButton>
        )}
      </section>
    </div>
  );
}

/** Al encender una función: cómo sacarle partido, en 2-4 frases. */
export function FeatureTips({ feature, onClose }: { feature: keyof Features | null; onClose: () => void }) {
  const f = FEATURE_INFO.find((x) => x.key === feature);
  return (
    <Sheet open={!!f} onClose={onClose} title={f ? `${f.label}: cómo sacarle partido` : ''}>
      {f && (
        <div className="flex flex-col gap-3">
          <ol className="flex flex-col gap-2.5">
            {f.tips.map((t, i) => (
              <li key={i} className="flex gap-3 text-[15px]">
                <span className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-sm font-bold" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
          <button className="btn btn-primary mt-2" onClick={onClose}>Entendido</button>
        </div>
      )}
    </Sheet>
  );
}
