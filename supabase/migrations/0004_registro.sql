-- HouseRhythm · registro de lo que pasa de verdad (hecho / no se hizo / a otra hora)
do $$
begin
  create table if not exists public.logs (
    household_id uuid not null references public.households(id) on delete cascade,
    id text not null,
    data jsonb not null,
    created_by uuid references auth.users(id) default auth.uid(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (household_id, id)
  );
  alter table public.logs enable row level security;
  drop policy if exists "casa: leer" on public.logs;
  drop policy if exists "casa: crear" on public.logs;
  drop policy if exists "casa: editar" on public.logs;
  drop policy if exists "casa: borrar" on public.logs;
  create policy "casa: leer" on public.logs for select using (public.is_household_member(household_id));
  create policy "casa: crear" on public.logs for insert with check (public.is_household_member(household_id));
  create policy "casa: editar" on public.logs for update using (public.is_household_member(household_id));
  create policy "casa: borrar" on public.logs for delete using (public.is_household_member(household_id));
  grant select, insert, update, delete on public.logs to authenticated;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'logs') then
    alter publication supabase_realtime add table public.logs;
  end if;
end $$;
