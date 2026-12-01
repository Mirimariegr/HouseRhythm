-- HouseRhythm · esquema inicial
-- Cada casa (household) tiene usuarios (household_users). Todos los de la casa ven y editan todo.
-- Las colecciones guardan cada elemento como jsonb (mismo formato que src/core/model.ts).

create extension if not exists pgcrypto;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  timezone text not null default 'Europe/Oslo',
  week_starts_on int not null default 1,
  buffer_min int not null default 0,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.household_users (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member',
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.invites (
  token text primary key default encode(gen_random_bytes(16), 'hex'),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid references auth.users(id) default auth.uid(),
  expires_at timestamptz not null default now() + interval '14 days'
);

-- ¿El usuario actual pertenece a la casa? (security definer evita recursión en RLS)
create or replace function public.is_household_member(h uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_users where household_id = h and user_id = auth.uid());
$$;

alter table public.households enable row level security;
alter table public.household_users enable row level security;
alter table public.invites enable row level security;

create policy "ver mi casa" on public.households for select using (public.is_household_member(id));
create policy "editar mi casa" on public.households for update using (public.is_household_member(id));
create policy "ver miembros de mi casa" on public.household_users for select using (public.is_household_member(household_id));
create policy "ver invitaciones de mi casa" on public.invites for select using (public.is_household_member(household_id));

-- Colecciones
do $$
declare t text;
begin
  foreach t in array array['members','templates','routines','exceptions','commitments','tasks'] loop
    execute format($f$
      create table public.%1$I (
        household_id uuid not null references public.households(id) on delete cascade,
        id text not null,
        data jsonb not null,
        created_by uuid references auth.users(id) default auth.uid(),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (household_id, id)
      );
      alter table public.%1$I enable row level security;
      create policy "casa: leer" on public.%1$I for select using (public.is_household_member(household_id));
      create policy "casa: crear" on public.%1$I for insert with check (public.is_household_member(household_id));
      create policy "casa: editar" on public.%1$I for update using (public.is_household_member(household_id));
      create policy "casa: borrar" on public.%1$I for delete using (public.is_household_member(household_id));
      alter publication supabase_realtime add table public.%1$I;
    $f$, t);
  end loop;
end $$;

alter publication supabase_realtime add table public.households;

-- Crear casa: la crea y te hace miembro.
create or replace function public.create_household(house_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión'; end if;
  insert into public.households (name, created_by) values (house_name, auth.uid()) returning id into hid;
  insert into public.household_users (household_id, user_id, role) values (hid, auth.uid(), 'owner');
  return hid;
end $$;

-- Crear enlace de invitación (solo miembros de la casa).
create or replace function public.create_invite(target_household uuid)
returns text language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  if not public.is_household_member(target_household) then raise exception 'No perteneces a esta casa'; end if;
  insert into public.invites (household_id) values (target_household) returning token into tok;
  return tok;
end $$;

-- Aceptar invitación: te une a la casa.
create or replace function public.accept_invite(invite_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión'; end if;
  select household_id into hid from public.invites where token = invite_token and expires_at > now();
  if hid is null then raise exception 'Invitación no válida o caducada'; end if;
  insert into public.household_users (household_id, user_id) values (hid, auth.uid()) on conflict do nothing;
  return hid;
end $$;

grant execute on function public.create_household(text) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
