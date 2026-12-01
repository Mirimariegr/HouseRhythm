import { useState } from 'react';
import type { HouseData, Member } from '../core/model';
import { uid } from '../core/ids';
import { MEMBER_COLORS, PERSON_EMOJIS, PET_EMOJIS } from '../core/library';
import { getState, remove, setMe, upsert } from '../store';
import { Avatar, Field, Segmented, Sheet, Toggle } from './controls';
import { useMembers, useUi } from './ctx';

export function FamilyView({ data, meId }: { data: HouseData; meId: string | null }) {
  const ui = useUi();
  const { sorted } = useMembers(data);
  const count = (id: string) => data.routines.filter((r) => r.memberId === id).length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm muted">Personas y mascotas de la casa. Toca para editar.</p>
      <ul className="flex flex-col gap-2">
        {sorted.map((m) => (
          <li key={m.id}>
            <button className="card w-full p-3 flex items-center gap-3 text-left" style={{ borderLeft: `6px solid ${m.color}` }} onClick={() => ui.openMember(m)}>
              <Avatar member={m} size={48} />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-lg leading-tight">{m.name} {m.id === meId && <span className="text-xs font-semibold muted">(tú)</span>}</div>
                <div className="text-xs muted flex flex-wrap gap-x-2">
                  <span>{m.kind === 'pet' ? 'Mascota' : 'Persona'}</span>
                  {m.isPriority && <span>· ⭐ Prioritario</span>}
                  {m.kind === 'person' && m.canCare && <span>· 🤝 Puede acompañar</span>}
                  {count(m.id) > 0 && <span>· {count(m.id)} rutinas</span>}
                </div>
              </div>
              <span className="muted">›</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn btn-primary" onClick={() => ui.openMember()}>+ Añadir miembro</button>
    </div>
  );
}

async function resizeImage(file: File, size = 160): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const s = Math.min(img.width, img.height);
    c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function MemberSheet({ member, open, data, onClose }: { member?: Member; open: boolean; data: HouseData; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={member ? member.name : 'Nuevo miembro'}>
      {open && <MemberForm key={member?.id ?? 'new'} member={member} data={data} onClose={onClose} />}
    </Sheet>
  );
}

function MemberForm({ member, data, onClose }: { member?: Member; data: HouseData; onClose: () => void }) {
  const [m, setM] = useState<Member>(
    member ?? {
      id: uid('m'), householdId: data.household.id, name: '', kind: 'person',
      color: MEMBER_COLORS[data.members.length % MEMBER_COLORS.length], avatar: undefined,
      isPriority: false, canCare: true, order: data.members.length,
    },
  );
  const [error, setError] = useState('');
  const set = (p: Partial<Member>) => setM((x) => ({ ...x, ...p }));
  const emojis = m.kind === 'pet' ? PET_EMOJIS : PERSON_EMOJIS;
  const isMe = getState().meId === m.id;

  const save = () => {
    if (!m.name.trim()) return setError('Ponle un nombre.');
    upsert<Member>('members', { ...m, name: m.name.trim(), canCare: m.kind === 'person' && m.canCare });
    onClose();
  };
  const del = () => {
    if (!member) return;
    const n = data.routines.filter((r) => r.memberId === m.id).length + data.commitments.filter((c) => c.memberId === m.id).length;
    if (!confirm(`¿Borrar a ${m.name}?${n ? ` También se borrarán sus ${n} rutinas y compromisos.` : ''}`)) return;
    data.routines.filter((r) => r.memberId === m.id).forEach((r) => remove('routines', r.id));
    data.commitments.filter((c) => c.memberId === m.id).forEach((c) => remove('commitments', c.id));
    remove('members', m.id);
    onClose();
  };

  return (
    <div>
      <div className="flex justify-center mb-4"><Avatar member={{ ...m, name: m.name || '?' }} size={88} /></div>
      <Segmented value={m.kind} onChange={(kind) => set({ kind, avatar: undefined, canCare: kind === 'person', isPriority: kind === 'pet' ? m.isPriority : m.isPriority })}
        options={[{ value: 'person', label: '🧑 Persona' }, { value: 'pet', label: '🐾 Mascota' }]} />
      <Field label="Nombre"><input className="field" value={m.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!member} /></Field>
      <Field label="Imagen">
        <div className="flex flex-wrap gap-1.5 items-center">
          {emojis.map((e) => (
            <button type="button" key={e} aria-pressed={m.avatar === e} className="chip !px-0 w-10 justify-center text-lg" onClick={() => set({ avatar: e })}>{e}</button>
          ))}
          <label className="chip cursor-pointer">
            📷 Foto
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) set({ avatar: await resizeImage(f) });
            }} />
          </label>
        </div>
      </Field>
      <Field label="Color">
        <div className="flex flex-wrap gap-2">
          {MEMBER_COLORS.map((c) => (
            <button type="button" key={c} aria-label={c} aria-pressed={m.color === c} onClick={() => set({ color: c })}
              className="w-10 h-10 rounded-full" style={{ background: c, outline: m.color === c ? '3px solid var(--ink)' : 'none', outlineOffset: 2 }} />
          ))}
          <input type="color" value={m.color} onChange={(e) => set({ color: e.target.value })} className="w-10 h-10 rounded-full" aria-label="Otro color" />
        </div>
      </Field>
      <Toggle checked={m.isPriority} onChange={(isPriority) => set({ isPriority })} label="⭐ Prioritario" hint="Sus rutinas se colocan antes que las de los demás." />
      {m.kind === 'person' && (
        <Toggle checked={m.canCare} onChange={(canCare) => set({ canCare })} label="🤝 Puede acompañar" hint="La app puede asignarle paseos, cuidados…" />
      )}
      {m.kind === 'person' && member && (
        <button className="btn btn-ghost w-full mt-2" onClick={() => setMe(isMe ? null : m.id)}>{isMe ? 'No soy yo' : '📱 Soy yo (en este móvil)'}</button>
      )}
      {error && <p className="conflict font-semibold text-sm my-2">{error}</p>}
      <div className="flex gap-2 mt-4">
        {member && <button className="btn btn-danger" onClick={del}>🗑️</button>}
        <button className="btn btn-primary flex-1" onClick={save}>Guardar</button>
      </div>
    </div>
  );
}
