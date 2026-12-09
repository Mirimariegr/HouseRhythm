-- HouseRhythm · comida: alimentos, recetas, menú/diario y (privado) peso y medidas.
-- foods, recipes, meals: las ve toda la casa.
-- body: peso, medidas y objetivo de kcal. SOLO lo ve quien lo apunta (aunque compartáis casa).
do $$
declare
  t text;
begin
  foreach t in array array['foods', 'recipes', 'meals', 'body'] loop
    execute format($f$
      create table if not exists public.%1$I (
        household_id uuid not null references public.households(id) on delete cascade,
        id text not null,
        data jsonb not null,
        created_by uuid references auth.users(id) default auth.uid(),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (household_id, id)
      )$f$, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "casa: leer" on public.%I', t);
    execute format('drop policy if exists "casa: crear" on public.%I', t);
    execute format('drop policy if exists "casa: editar" on public.%I', t);
    execute format('drop policy if exists "casa: borrar" on public.%I', t);
    execute format('drop policy if exists "solo yo: leer" on public.%I', t);
    execute format('drop policy if exists "solo yo: crear" on public.%I', t);
    execute format('drop policy if exists "solo yo: editar" on public.%I', t);
    execute format('drop policy if exists "solo yo: borrar" on public.%I', t);
    if t = 'body' then
      execute format('create policy "solo yo: leer" on public.%I for select using (created_by = auth.uid() and public.is_household_member(household_id))', t);
      execute format('create policy "solo yo: crear" on public.%I for insert with check (created_by = auth.uid() and public.is_household_member(household_id))', t);
      execute format('create policy "solo yo: editar" on public.%I for update using (created_by = auth.uid()) with check (created_by = auth.uid())', t);
      execute format('create policy "solo yo: borrar" on public.%I for delete using (created_by = auth.uid())', t);
    else
      execute format('create policy "casa: leer" on public.%I for select using (public.is_household_member(household_id))', t);
      execute format('create policy "casa: crear" on public.%I for insert with check (public.is_household_member(household_id))', t);
      execute format('create policy "casa: editar" on public.%I for update using (public.is_household_member(household_id))', t);
      execute format('create policy "casa: borrar" on public.%I for delete using (public.is_household_member(household_id))', t);
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
