import { useState } from 'react';
import type { HouseData, Template } from '../core/model';
import { uid } from '../core/ids';
import { ACTIVITY_ICONS, CATEGORIES } from '../core/library';
import { isValidTime } from '../core/time';
import { S, shortDate } from '../i18n';
import { remove, upsert } from '../store';
import { Avatar, ConfirmButton, Field, IconPicker, MemberPicker, Segmented, Sheet, Toggle } from './controls';
import { Icon } from './icons';
import { useMembers, useUi } from './ctx';

type Tab = 'routine' | 'commitment' | 'task' | 'library';

export function RulesView({ data }: { data: HouseData }) {
  const ui = useUi();
  const { sorted, byId } = useMembers(data);
  const [tab, setTab] = useState<Tab>('library');
  const dayNames = (w: number[]) => (w.length === 0 || w.length === 7 ? 'Todos los días' : [1, 2, 3, 4, 5, 6, 0].filter((d) => w.includes(d)).map((d) => S.weekdaysShort[d]).join(' '));

  return (
    <div>
      <Segmented value={tab} onChange={setTab} options={[
        { value: 'library', label: 'Biblioteca' }, { value: 'commitment', label: 'Hora fija' },
        { value: 'routine', label: 'Rutinas' }, { value: 'task', label: 'Tareas' },
      ]} />

      {tab === 'library' ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm muted">Actividades predefinidas y las que guardáis vosotros. Toca «Usar» para apuntarla rápido.</p>
          {data.templates.map((t) => (
            <div key={t.id} className="card p-3 flex items-center gap-3">
              <span className="text-2xl">{t.icon ?? '•'}</span>
              <button className="min-w-0 flex-1 text-left" onClick={() => ui.openTemplate(t)}>
                <div className="font-semibold">{t.name}</div>
                <div className="text-xs muted">
                  {S.kinds[t.kind]} · {t.start && t.end ? `${t.start}–${t.end}` : `${t.durationMin ?? '?'} min`}
                  {t.memberId ? ` · ${byId.get(t.memberId)?.name}` : ''}{t.needsCare ? ' · con acompañante' : ''}
                </div>
              </button>
              <button className="btn btn-ghost !min-h-9 text-sm" onClick={() => ui.openEntry({ template: t, kind: t.kind })}>Usar</button>
            </div>
          ))}
          <button className="btn btn-primary mt-2" onClick={() => ui.openTemplate()}>+ Nueva actividad</button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {[...sorted, undefined].map((m) => {
            const items =
              tab === 'routine' ? data.routines.filter((r) => r.memberId === m?.id).sort((a, b) => a.start.localeCompare(b.start)).map((r) => ({ id: r.id, icon: r.icon, title: r.title, sub: `${r.start}–${r.end} · ${dayNames(r.weekdays)}${r.needsCare ? ` · 🤝 ${r.preferredCaregiverId ? byId.get(r.preferredCaregiverId)?.name : 'quien esté libre'}` : ''}` }))
              : tab === 'commitment' ? data.commitments.filter((c) => c.memberId === m?.id).sort((a, b) => b.date.localeCompare(a.date)).map((c) => ({ id: c.id, icon: c.icon, title: c.title, sub: `${c.repeatWeekly ? `Cada ${S.weekdaysLong[new Date(c.date).getUTCDay()]} desde ${shortDate(c.date)}` : shortDate(c.date)} · ${c.start}–${c.end}` }))
              : data.tasks.filter((t) => t.memberId === m?.id).map((t) => ({ id: t.id, icon: t.icon, title: t.title, sub: `${t.durationMin} min · ${t.repeatWeekdays?.length ? dayNames(t.repeatWeekdays) : t.date ? shortDate(t.date) : 'esta semana'}${t.done ? ' · ✓ hecha' : ''}` }));
            if (!items.length) return null;
            return (
              <section key={m?.id ?? 'house'}>
                <h3 className="flex items-center gap-2 font-bold mb-2">{m ? <><Avatar member={m} size={24} /> {m.name}</> : '🏠 De la casa'}</h3>
                <ul className="flex flex-col gap-2">
                  {items.map((it) => (
                    <li key={it.id}>
                      <button className="card w-full p-3 text-left flex items-center gap-3" onClick={() => ui.openEntry({ kind: tab, editId: it.id })}>
                        <span className="text-xl">{it.icon ?? '•'}</span>
                        <span className="min-w-0"><span className="block font-semibold">{it.title}</span><span className="block text-xs muted">{it.sub}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <button className="btn btn-primary" onClick={() => ui.openEntry({ kind: tab })}>+ {S.add} {S.kinds[tab].toLowerCase()}</button>
        </div>
      )}
    </div>
  );
}

export function TemplateSheet({ template, open, data, onClose }: { template?: Template; open: boolean; data: HouseData; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={template && data.templates.some((x) => x.id === template.id) ? template.name : 'Nueva actividad'}>
      {open && <TemplateForm key={template?.id ?? 'new'} template={template} data={data} onClose={onClose} />}
    </Sheet>
  );
}

function TemplateForm({ template, data, onClose }: { template?: Template; data: HouseData; onClose: () => void }) {
  const { sorted } = useMembers(data);
  const [t, setT] = useState<Template>(template ?? {
    id: uid('tpl'), householdId: data.household.id, kind: 'task', name: '', displayTitle: '', aliases: [],
    travelBefore: 0, travelAfter: 0, needsCare: false, durationMin: 30,
  });
  const [fixedTime, setFixedTime] = useState(!!(template?.start && template?.end));
  const [error, setError] = useState('');
  const set = (p: Partial<Template>) => setT((x) => ({ ...x, ...p }));

  const save = () => {
    if (!t.name.trim()) return setError('Ponle un nombre.');
    if (fixedTime && (!isValidTime(t.start ?? '') || !isValidTime(t.end ?? ''))) return setError('Revisa las horas.');
    upsert<Template>('templates', {
      ...t, name: t.name.trim(), displayTitle: (t.displayTitle || t.name).trim(),
      start: fixedTime ? t.start : undefined, end: fixedTime ? t.end : undefined,
    });
    onClose();
  };

  return (
    <div>
      <Segmented value={t.kind} onChange={(kind) => set({ kind })} options={(['commitment', 'routine', 'task'] as const).map((k) => ({ value: k, label: S.kinds[k] }))} />
      <Field label="Categoría">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button type="button" key={c.id} className="chip text-sm" aria-pressed={(t.category ?? 'otros') === c.id} onClick={() => set({ category: c.id })}>{c.icon} {c.label}</button>
          ))}
        </div>
      </Field>
      <Field label="Nombre en la biblioteca"><input className="field" value={t.name} onChange={(e) => set({ name: e.target.value })} placeholder="Hospital mañana" /></Field>
      <Field label="Cómo se ve en la agenda"><input className="field" value={t.displayTitle} onChange={(e) => set({ displayTitle: e.target.value })} placeholder="Trabajo" /></Field>
      <Field label="Icono"><IconPicker value={t.icon} options={ACTIVITY_ICONS} onChange={(icon) => set({ icon })} /></Field>
      <Toggle checked={fixedTime} onChange={setFixedTime} label="Tiene horario fijo" hint="Por ejemplo, un turno de 06:00 a 16:00." />
      {fixedTime ? (
        <div className="grid grid-cols-2 gap-2 mt-2">
          <Field label="Empieza"><input type="time" className="field" value={t.start ?? ''} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="Termina"><input type="time" className="field" value={t.end ?? ''} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
      ) : (
        <Field label="Duración (min)"><input type="number" min={5} step={5} className="field" value={t.durationMin ?? 30} onChange={(e) => set({ durationMin: Number(e.target.value) || 0 })} /></Field>
      )}
      <Field label="Solo para" hint="Si no eliges, sirve para cualquiera.">
        <MemberPicker members={sorted} value={t.memberId} allowNone noneLabel="Cualquiera" onChange={(memberId) => set({ memberId })} />
      </Field>
      <Toggle checked={t.needsCare} onChange={(needsCare) => set({ needsCare })} label="Necesita a alguien" />
      {t.kind === 'commitment' && (
        <div className="grid grid-cols-2 gap-2 mt-2">
          <Field label="Ir (min)"><input type="number" min={0} step={5} className="field" value={t.travelBefore} onChange={(e) => set({ travelBefore: Number(e.target.value) || 0 })} /></Field>
          <Field label="Volver (min)"><input type="number" min={0} step={5} className="field" value={t.travelAfter} onChange={(e) => set({ travelAfter: Number(e.target.value) || 0 })} /></Field>
        </div>
      )}
      <Field label="Otras formas de decirlo" hint="Separadas por comas. Servirán para escribir «Cristian de mañana el martes».">
        <input className="field" value={t.aliases.join(', ')} onChange={(e) => set({ aliases: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
      </Field>
      {error && <p className="conflict font-semibold text-sm my-2">{error}</p>}
      <div className="flex gap-2 mt-4">
        {template && data.templates.some((x) => x.id === template.id) && <ConfirmButton onConfirm={() => { remove('templates', t.id); onClose(); }} confirmLabel="¿Borrar?"><Icon name="trash" size={18} /></ConfirmButton>}
        <button className="btn btn-primary flex-1" onClick={save}>Guardar</button>
      </div>
    </div>
  );
}
