import { useState } from 'react';
import type { HouseData, Member } from '../core/model';
import { uid } from '../core/ids';
import { MEMBER_COLORS, PERSON_EMOJIS, PET_EMOJIS } from '../core/library';
import { supabase } from '../data/supabaseClient';
import { createInvite } from '../data/supabaseRepo';
import { getState, remove, setMe, upsert, useApp } from '../store';
import { Avatar, ConfirmButton, Field, Segmented, Sheet, Toggle } from './controls';
import { Icon } from './icons';
import { useMembers, useUi } from './ctx';
import { AccountTour } from './AccountTour';

export type MemberDraft = Omit<Member, 'householdId' | 'order'> & { householdId?: string; order?: number };

export function newMemberDraft(kind: Member['kind'], index: number, extra: Partial<MemberDraft> = {}): MemberDraft {
  return {
    id: uid('m'), name: '', kind, color: MEMBER_COLORS[index % MEMBER_COLORS.length],
    avatar: kind === 'pet' ? '🐶' : undefined, isPriority: kind === 'pet', canCare: kind === 'person', ...extra,
  };
}

function roleLabel(m: Member | MemberDraft, accounts: boolean): string {
  if (m.kind === 'pet') return 'Mascota';
  if (!m.canCare) return 'Niño/a o persona a cargo';
  if (!accounts) return 'Adulto';
  return m.userId ? 'Adulto · con cuenta' : 'Adulto · sin cuenta';
}

export function FamilyView({ data, meId }: { data: HouseData; meId: string | null }) {
  const ui = useUi();
  const app = useApp();
  const { sorted } = useMembers(data);
  const count = (id: string) => data.routines.filter((r) => r.memberId === id).length;
  return (
    <div className="flex flex-col gap-4">
      <InviteCard data={data} mode={app.mode} />
      <ul className="flex flex-col gap-2">
        {sorted.map((m) => (
          <li key={m.id}>
            <button className="card w-full p-3 flex items-center gap-3 text-left" onClick={() => ui.openMember(m)}>
              <Avatar member={m} size={48} />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-lg leading-tight">{m.name} {m.id === meId && <span className="text-xs font-semibold muted">(tú)</span>}</div>
                <div className="text-xs muted flex flex-wrap gap-x-2">
                  <span>{roleLabel(m, app.mode === 'supabase')}</span>
                  {m.isPriority && <span>· Prioritario</span>}
                  {m.kind === 'person' && m.canCare && <span>· Puede acompañar</span>}
                  {count(m.id) > 0 && <span>· {count(m.id)} rutinas</span>}
                </div>
              </div>
              <span className="muted">›</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn btn-primary" onClick={() => ui.openMember()}>+ Añadir a la familia</button>
    </div>
  );
}

function InviteCard({ data, mode }: { data: HouseData; mode: 'local' | 'supabase' }) {
  const [link, setLink] = useState('');
  const [tour, setTour] = useState(false);
  const invitee = data.members.find((m) => m.kind === 'person' && m.canCare && m.id !== getState().meId);
  const [msg, setMsg] = useState('');
  const make = async () => {
    try {
      const token = await createInvite(supabase!, data.household.id);
      setLink(`${location.origin}${location.pathname}?invite=${token}`);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMsg('Enlace copiado');
    } catch {
      setMsg('Mantén pulsado el enlace para copiarlo');
    }
  };
  return (
    <section className="card p-4" style={{ background: 'color-mix(in srgb, var(--color-brand) 8%, var(--card))' }}>
      <h2 className="flex items-center gap-2 text-lg font-bold"><Icon name="invite" size={20} className="text-[var(--brand)]" /> Invitar a tu familia</h2>
      {mode === 'local' ? (
        <>
          <p className="text-sm muted mt-1 mb-2">
            Crearás un enlace para mandarlo por WhatsApp: quien lo abra se registra con su email y elige quién es. En esta versión de prueba puedes ver cómo será.
          </p>
          <button className="btn btn-primary w-full" onClick={() => setTour(true)}><Icon name="eye" size={18} /> Ver cómo lo recibe {invitee?.name ?? 'la otra persona'}</button>
          {tour && <AccountTour data={data} inviterId={getState().meId} onClose={() => setTour(false)} />}
        </>
      ) : link ? (
        <>
          <p className="text-sm muted mt-1 mb-2">Mándalo por WhatsApp. Al abrirlo se registra y elige quién es. Caduca en 14 días.</p>
          <input id="invite-link" className="field text-xs" readOnly value={link} onFocus={(e) => e.target.select()} />
          <div className="flex gap-2 mt-2">
            <button className="btn btn-ghost flex-1" onClick={copy}>Copiar</button>
            <a className="btn btn-ghost flex-1 text-center" href={`https://wa.me/?text=${encodeURIComponent(`Únete a ${data.household.name} en HouseRhythm: ${link}`)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm muted mt-1 mb-2">Crea un enlace para que otra persona adulta se una a {data.household.name} con su propia cuenta.</p>
          <button className="btn btn-primary w-full" onClick={make}>Crear enlace de invitación</button>
        </>
      )}
      {msg && <p className="text-xs mt-2">{msg}</p>}
    </section>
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

type Role = 'adult' | 'child' | 'pet';
const roleOf = (m: MemberDraft): Role => (m.kind === 'pet' ? 'pet' : m.canCare ? 'adult' : 'child');

/** Campos de un miembro: imagen, nombre, tipo, color y reglas. */
export function MemberFields({ m, set, fixedRole }: { m: MemberDraft; set: (p: Partial<MemberDraft>) => void; fixedRole?: boolean }) {
  const emojis = m.kind === 'pet' ? PET_EMOJIS : PERSON_EMOJIS;
  return (
    <div>
      <div className="flex justify-center mb-4"><Avatar member={{ ...(m as Member), name: m.name || '?' }} size={88} /></div>
      {!fixedRole && (
        <Segmented value={roleOf(m)} onChange={(r) => set({
          kind: r === 'pet' ? 'pet' : 'person', canCare: r === 'adult', isPriority: r === 'pet' ? true : m.isPriority,
          avatar: r === 'pet' ? (m.kind === 'pet' ? m.avatar : '🐶') : m.kind === 'pet' ? undefined : m.avatar,
        })} options={[{ value: 'adult', label: '🧑 Adulto' }, { value: 'child', label: '🧒 Niño/a' }, { value: 'pet', label: '🐾 Mascota' }]} />
      )}
      <Field label="Nombre"><input id="member-name" className="field" value={m.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="Imagen">
        <div className="flex flex-wrap gap-1.5 items-center">
          {emojis.map((e) => (
            <button type="button" key={e} aria-pressed={m.avatar === e} className="chip !px-0 w-10 justify-center text-lg" onClick={() => set({ avatar: e })}>{e}</button>
          ))}
          <label className="chip cursor-pointer">
            Foto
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
        </div>
      </Field>
      {!fixedRole && (
        <>
          <Toggle checked={m.isPriority} onChange={(isPriority) => set({ isPriority })} label="Prioritario" hint="Sus rutinas se organizan antes que las de los demás." />
          {m.kind === 'person' && (
            <Toggle checked={m.canCare} onChange={(canCare) => set({ canCare })} label="Puede acompañar" hint="La app puede encargarle paseos, cuidados…" />
          )}
        </>
      )}
    </div>
  );
}

export function MemberSheet({ member, open, data, onClose }: { member?: Member; open: boolean; data: HouseData; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={member ? member.name : 'Añadir a la familia'}>
      {open && <MemberForm key={member?.id ?? 'new'} member={member} data={data} onClose={onClose} />}
    </Sheet>
  );
}

function MemberForm({ member, data, onClose }: { member?: Member; data: HouseData; onClose: () => void }) {
  const ui = useUi();
  const [m, setM] = useState<MemberDraft>(member ?? newMemberDraft('person', data.members.length));
  const [error, setError] = useState('');
  const set = (p: Partial<MemberDraft>) => setM((x) => ({ ...x, ...p }));
  const isMe = getState().meId === m.id;
  const linked = data.routines.filter((r) => r.memberId === m.id).length + data.commitments.filter((c) => c.memberId === m.id).length;

  const save = () => {
    if (!m.name.trim()) return setError('Ponle un nombre.');
    upsert<Member>('members', {
      ...m, householdId: data.household.id, order: m.order ?? data.members.length,
      name: m.name.trim(), canCare: m.kind === 'person' && m.canCare,
    });
    onClose();
  };
  const del = () => {
    data.routines.filter((r) => r.memberId === m.id).forEach((r) => remove('routines', r.id));
    data.commitments.filter((c) => c.memberId === m.id).forEach((c) => remove('commitments', c.id));
    remove('members', m.id);
    onClose();
  };

  return (
    <div>
      <MemberFields m={m} set={set} />
      {m.kind === 'person' && member && getState().mode === 'local' && (
        <button className="btn btn-ghost w-full mt-2" onClick={() => setMe(isMe ? null : m.id)}>{isMe ? 'No soy yo' : 'Soy yo (en este móvil)'}</button>
      )}
      {member && (
        <button className="btn btn-ghost w-full mt-2" onClick={() => ui.showMember(member.id)}><Icon name="calendar" size={18} /> Ver su horario</button>
      )}
      {error && <p className="conflict font-semibold text-sm my-2">{error}</p>}
      <div className="flex gap-2 mt-4">
        {member && !isMe && <ConfirmButton onConfirm={del} confirmLabel={`¿Borrar a ${m.name}${linked ? ` y sus ${linked} cosas` : ''}?`}><Icon name="trash" size={18} /></ConfirmButton>}
        <button className="btn btn-primary flex-1" onClick={save}>Guardar</button>
      </div>
    </div>
  );
}
