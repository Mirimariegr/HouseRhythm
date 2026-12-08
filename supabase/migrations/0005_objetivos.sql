-- HouseRhythm · objetivos semanales flexibles (horas o veces por semana)
do $$
begin
  create table if not exists public.goals (
    household_id uuid not null references public.households(id) on delete cascade,
    id text not null,
    data jsonb not null,
    created_by uuid references auth.users(id) default auth.uid(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (household_id, id)
  );
  alter table public.goals enable row level security;
  drop policy if exists "casa: leer" on public.goals;
  drop policy if exists "casa: crear" on public.goals;
  drop policy if exists "casa: editar" on public.goals;
  drop policy if exists "casa: borrar" on public.goals;
  create policy "casa: leer" on public.goals for select using (public.is_household_member(household_id));
  create policy "casa: crear" on public.goals for insert with check (public.is_household_member(household_id));
  create policy "casa: editar" on public.goals for update using (public.is_household_member(household_id));
  create policy "casa: borrar" on public.goals for delete using (public.is_household_member(household_id));
  grant select, insert, update, delete on public.goals to authenticated;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'goals') then
    alter publication supabase_realtime add table public.goals;
  end if;
end $$;
