import { useState } from 'react';
import { isAway, type Absence, type HouseData, type Member } from '../core/model';
import { nowIn } from '../core/time';
import { shortDate, t } from '../i18n';
import { uid } from '../core/ids';
import { MEMBER_COLORS, PERSON_EMOJIS, PET_EMOJIS } from '../core/library';
import { supabase } from '../data/supabaseClient';
import { createInvite } from '../data/supabaseRepo';
import { getState, setMe, upsert, useApp, removeMany } from '../store';
import { Avatar, ConfirmButton, Field, Segmented, Sheet, Toggle } from './controls';
import { Icon } from './icons';
import { useMembers, useUi } from './ctx';
import { AccountTour } from './AccountTour';
import { ImageCropper } from './ImageCropper';

export type MemberDraft = Omit<Member, 'householdId' | 'order'> & { householdId?: string; order?: number };

export function newMemberDraft(kind: Member['kind'], index: number, extra: Partial<MemberDraft> = {}): MemberDraft {
  return {
    id: uid('m'), name: '', kind, color: MEMBER_COLORS[index % MEMBER_COLORS.length],
    avatar: kind === 'pet' ? '🐶' : undefined, isPriority: kind === 'pet', canCare: kind === 'person', ...extra,
  };
}

function roleLabel(m: Member | MemberDraft, accounts: boolean): string {
  if (m.kind === 'pet') return 'Mascota';
  if (!m.canCare) return t('Niño/a o persona a cargo');
  if (!accounts) return 'Adulto';
  return m.userId ? t('Adulto · con cuenta') : t('Adulto · sin cuenta');
}

export function FamilyView({ data, meId }: { data: HouseData; meId: string | null }) {
  const ui = useUi();
  const app = useApp();
  const { sorted } = useMembers(data);
  const count = (id: string) => data.routines.filter((r) => r.memberId === id).length;
  const today = nowIn(data.household.timezone).date;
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
                  {m.isPriority && <span>{t('· Prioritario')}</span>}
                  {m.kind === 'person' && m.canCare && <span>{t('· Puede acompañar')}</span>}
                  {count(m.id) > 0 && <span>· {count(m.id)}{t(' rutinas')}</span>}
                  {m.inactive ? <span className="font-semibold warn">{t('· Inactivo')}</span> : isAway(m, today) && <span className="font-semibold warn">{t('· Fuera hoy')}</span>}
                </div>
              </div>
              <span className="muted">›</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn btn-primary" onClick={() => ui.openMember()}>{t('+ Añadir a la familia')}</button>
    </div>
  );
}

export function InviteCard({ data, mode }: { data: HouseData; mode: 'local' | 'supabase' }) {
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
      setMsg(t('Enlace copiado'));
    } catch {
      setMsg(t('Mantén pulsado el enlace para copiarlo'));
    }
  };
  return (
    <section className="card p-4" style={{ background: 'color-mix(in srgb, var(--color-brand) 8%, var(--card))' }}>
      <h2 className="flex items-center gap-2 text-lg font-bold"><Icon name="invite" size={20} className="text-[var(--brand)]" /> {t('Invitar a tu familia')}</h2>
      {mode === 'local' ? (
        <>
          <p className="text-sm muted mt-1 mb-2">
            {t('Crearás un enlace para mandarlo por WhatsApp: quien lo abra se registra con su email y elige quién es. En esta versión de prueba puedes ver cómo será.')}
          </p>
          <button className="btn btn-primary w-full" onClick={() => setTour(true)}><Icon name="eye" size={18} /> {t('Ver cómo lo recibe ')}{invitee?.name ?? t('la otra persona')}</button>
          {tour && <AccountTour data={data} inviterId={getState().meId} onClose={() => setTour(false)} />}
        </>
      ) : link ? (
        <>
          <p className="text-sm muted mt-1 mb-2">{t('Mándalo por WhatsApp. Al abrirlo se registra y elige quién es. Caduca en 14 días.')}</p>
          <input id="invite-link" className="field text-xs" readOnly value={link} onFocus={(e) => e.target.select()} />
          <div className="flex gap-2 mt-2">
            <button className="btn btn-ghost flex-1" onClick={copy}>{t('Copiar')}</button>
            <a className="btn btn-ghost flex-1 text-center" href={`https://wa.me/?text=${encodeURIComponent(`Únete a ${data.household.name} en HouseRhythm: ${link}`)}`} target="_blank" rel="noreferrer">{t('WhatsApp')}</a>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm muted mt-1 mb-2">{t('Crea un enlace para que otra persona adulta se una a ')}{data.household.name}{t(' con su propia cuenta.')}</p>
          <button className="btn btn-primary w-full" onClick={make}>{t('Crear enlace de invitación')}</button>
        </>
      )}
      {msg && <p className="text-xs mt-2">{msg}</p>}
    </section>
  );
}

type Role = 'adult' | 'child' | 'pet';
const roleOf = (m: MemberDraft): Role => (m.kind === 'pet' ? 'pet' : m.canCare ? 'adult' : 'child');

/** Campos de un miembro: imagen, nombre, tipo, color y reglas. */
export function MemberFields({ m, set, fixedRole }: { m: MemberDraft; set: (p: Partial<MemberDraft>) => void; fixedRole?: boolean }) {
  const emojis = m.kind === 'pet' ? PET_EMOJIS : PERSON_EMOJIS;
  const [cropFile, setCropFile] = useState<File | null>(null);
  return (
    <div>
      {cropFile && <ImageCropper file={cropFile} onCancel={() => setCropFile(null)} onApply={(url) => { set({ avatar: url }); setCropFile(null); }} />}
      <div className="flex justify-center mb-4"><Avatar member={{ ...(m as Member), name: m.name || '?' }} size={88} /></div>
      {!fixedRole && (
        <Segmented value={roleOf(m)} onChange={(r) => set({
          kind: r === 'pet' ? 'pet' : 'person', canCare: r === 'adult', isPriority: r === 'pet' ? true : m.isPriority,
          avatar: r === 'pet' ? (m.kind === 'pet' ? m.avatar : '🐶') : m.kind === 'pet' ? undefined : m.avatar,
        })} options={[{ value: 'adult', label: '🧑 Adulto' }, { value: 'child', label: t('🧒 Niño/a') }, { value: 'pet', label: '🐾 Mascota' }]} />
      )}
      <Field label={t('Nombre')}><input id="member-name" className="field" value={m.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label={t('Imagen')}>
        <div className="flex flex-wrap gap-1.5 items-center">
          {emojis.map((e) => (
            <button type="button" key={e} aria-pressed={m.avatar === e} className="chip !px-0 w-10 justify-center text-lg" onClick={() => set({ avatar: e })}>{e}</button>
          ))}
          <label className="chip cursor-pointer">
            {t('Foto')}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setCropFile(f);
              e.target.value = '';
            }} />
          </label>
          {m.avatar?.startsWith('data:') && (
            <button type="button" className="chip text-sm" onClick={() => set({ avatar: undefined })}>{t('Quitar foto')}</button>
          )}
        </div>
      </Field>
      <Field label={t('Color')}>
        <div className="flex flex-wrap gap-2">
          {MEMBER_COLORS.map((c) => (
            <button type="button" key={c} aria-label={c} aria-pressed={m.color === c} onClick={() => set({ color: c })}
              className="w-10 h-10 rounded-full" style={{ background: c, outline: m.color === c ? '3px solid var(--ink)' : 'none', outlineOffset: 2 }} />
          ))}
        </div>
      </Field>
      {!fixedRole && (
        <>
          <Toggle checked={m.isPriority} onChange={(isPriority) => set({ isPriority })} label={t('Prioritario')} hint={t('Sus rutinas se organizan antes que las de los demás.')} />
          {m.kind === 'person' && (
            <Toggle checked={m.canCare} onChange={(canCare) => set({ canCare })} label={t('Puede acompañar')} hint={t('La app puede encargarle paseos, cuidados…')} />
          )}
        </>
      )}
    </div>
  );
}

export function MemberSheet({ member, open, data, onClose }: { member?: Member; open: boolean; data: HouseData; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={member ? member.name : t('Añadir a la familia')}>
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
    if (!m.name.trim()) return setError(t('Ponle un nombre.'));
    upsert<Member>('members', {
      ...m, householdId: data.household.id, order: m.order ?? data.members.length,
      name: m.name.trim(), canCare: m.kind === 'person' && m.canCare,
    });
    onClose();
  };
  const del = () => {
    removeMany([
      ...data.routines.filter((r) => r.memberId === m.id).map((r) => ({ coll: 'routines' as const, id: r.id })),
      ...data.commitments.filter((c) => c.memberId === m.id).map((c) => ({ coll: 'commitments' as const, id: c.id })),
      { coll: 'members', id: m.id },
    ], t('{name} borrado de la familia', { name: m.name }));
    onClose();
  };

  return (
    <div>
      <MemberFields m={m} set={set} />
      <Availability m={m} set={set} />
      {m.kind === 'person' && member && getState().mode === 'local' && (
        <button className="btn btn-ghost w-full mt-2" onClick={() => setMe(isMe ? null : m.id)}>{isMe ? t('No soy yo') : t('Soy yo (en este móvil)')}</button>
      )}
      {member && (
        <button className="btn btn-ghost w-full mt-2" onClick={() => ui.showMember(member.id)}><Icon name="calendar" size={18} /> {t('Ver su horario')}</button>
      )}
      {error && <p className="conflict font-semibold text-sm my-2">{error}</p>}
      <div className="flex gap-2 mt-4">
        {member && !isMe && <ConfirmButton onConfirm={del} confirmLabel={linked ? t('¿Borrar a {name} y sus {n} cosas?', { name: m.name, n: linked }) : t('¿Borrar a {name}?', { name: m.name })}><Icon name="trash" size={18} /></ConfirmButton>}
        <button className="btn btn-primary flex-1" onClick={save}>{t('Guardar')}</button>
      </div>
    </div>
  );
}

/** Disponibilidad: inactivo o viajes con fechas. Esos días no se le asigna nada. */
function Availability({ m, set }: { m: MemberDraft; set: (p: Partial<MemberDraft>) => void }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const absences = m.absences ?? [];
  const pet = m.kind === 'pet';
  const add = () => {
    if (!from) return;
    const a: Absence = { id: uid('aus'), from, to: to && to >= from ? to : from, note: note.trim() || undefined };
    set({ absences: [...absences, a].sort((x, y) => x.from.localeCompare(y.from)) });
    setFrom('');
    setTo('');
    setNote('');
  };
  return (
    <section className="panel p-3 mt-3">
      <h3 className="font-bold mb-1">{t('Disponibilidad')}</h3>
      <Toggle checked={!!m.inactive} onChange={(inactive) => set({ inactive })} label={t('Inactivo')}
        hint={pet ? t('No sale su rutina ni pide compañía hasta que lo desactives.') : t('No se le asignan tareas ni acompañamientos hasta que lo desactives.')} />
      <p className="text-sm font-semibold mt-2">{pet ? t('Fuera de casa (residencia, viaje…)') : t('Viajes y ausencias')}</p>
      <p className="text-xs muted mb-2">{t('Esos días no se le asigna nada y no salen sus rutinas.')}</p>
      {absences.length > 0 && (
        <ul className="flex flex-col gap-1.5 mb-2">
          {absences.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2" style={{ background: 'var(--bg-deep)' }}>
              <span className="text-sm">{a.from === a.to ? shortDate(a.from) : `del ${shortDate(a.from)} al ${shortDate(a.to)}`}{a.note ? ` · ${a.note}` : ''}</span>
              <button type="button" className="muted px-1" aria-label={t('Quitar ausencia')} onClick={() => set({ absences: absences.filter((x) => x.id !== a.id) })}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold">{t('Desde')}<input id="abs-from" type="date" className="field mt-1" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs font-semibold">{t('Hasta')}<input id="abs-to" type="date" className="field mt-1" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <div className="flex gap-2 mt-2">
        <input id="abs-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Nota (opcional): viaje a Madrid')} />
        <button type="button" className="btn btn-ghost" disabled={!from} onClick={add}>{t('Añadir')}</button>
      </div>
    </section>
  );
}
