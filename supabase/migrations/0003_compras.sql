-- HouseRhythm · compras concretas e historial de precios
-- Mismo formato que las demás colecciones (household_id, id, data jsonb) y las mismas reglas.

do $$
declare t text;
begin
  foreach t in array array['trips','prices'] loop
    execute format($f$
      create table if not exists public.%1$I (
        household_id uuid not null references public.households(id) on delete cascade,
        id text not null,
        data jsonb not null,
        created_by uuid references auth.users(id) default auth.uid(),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (household_id, id)
      );
      alter table public.%1$I enable row level security;
      drop policy if exists "casa: leer" on public.%1$I;
      drop policy if exists "casa: crear" on public.%1$I;
      drop policy if exists "casa: editar" on public.%1$I;
      drop policy if exists "casa: borrar" on public.%1$I;
      create policy "casa: leer" on public.%1$I for select using (public.is_household_member(household_id));
      create policy "casa: crear" on public.%1$I for insert with check (public.is_household_member(household_id));
      create policy "casa: editar" on public.%1$I for update using (public.is_household_member(household_id));
      create policy "casa: borrar" on public.%1$I for delete using (public.is_household_member(household_id));
      grant select, insert, update, delete on public.%1$I to authenticated;
    $f$, t);
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
