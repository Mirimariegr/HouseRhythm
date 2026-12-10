-- HouseRhythm · avisos en el móvil (Web Push)
-- 1) push_subscriptions: el móvil u ordenador de cada persona que activa los avisos.
-- 2) push_queue: los avisos de las próximas horas (los calcula la app y los envía el servidor).
-- 3) Cada minuto, Supabase llama a la función «push», que envía los que tocan.
create extension if not exists pg_net;
create extension if not exists pg_cron;

do $$
begin
  create table if not exists public.push_subscriptions (
    endpoint text primary key,
    household_id uuid not null references public.households(id) on delete cascade,
    member_id text not null,
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    p256dh text not null,
    auth text not null,
    created_at timestamptz not null default now()
  );
  alter table public.push_subscriptions enable row level security;
  drop policy if exists "mis avisos: leer" on public.push_subscriptions;
  drop policy if exists "mis avisos: crear" on public.push_subscriptions;
  drop policy if exists "mis avisos: editar" on public.push_subscriptions;
  drop policy if exists "mis avisos: borrar" on public.push_subscriptions;
  create policy "mis avisos: leer" on public.push_subscriptions for select using (user_id = auth.uid());
  create policy "mis avisos: crear" on public.push_subscriptions for insert with check (user_id = auth.uid() and public.is_household_member(household_id));
  create policy "mis avisos: editar" on public.push_subscriptions for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_household_member(household_id));
  create policy "mis avisos: borrar" on public.push_subscriptions for delete using (user_id = auth.uid());
  grant select, insert, update, delete on public.push_subscriptions to authenticated;

  create table if not exists public.push_queue (
    household_id uuid not null references public.households(id) on delete cascade,
    key text not null,
    member_id text not null,
    fire_at timestamptz not null,
    title text not null,
    body text not null,
    url text,
    sent_at timestamptz,
    primary key (household_id, key)
  );
  create index if not exists push_queue_due on public.push_queue (fire_at) where sent_at is null;
  alter table public.push_queue enable row level security;
  drop policy if exists "casa: leer" on public.push_queue;
  drop policy if exists "casa: crear" on public.push_queue;
  drop policy if exists "casa: editar" on public.push_queue;
  drop policy if exists "casa: borrar" on public.push_queue;
  create policy "casa: leer" on public.push_queue for select using (public.is_household_member(household_id));
  create policy "casa: crear" on public.push_queue for insert with check (public.is_household_member(household_id));
  create policy "casa: editar" on public.push_queue for update using (public.is_household_member(household_id));
  create policy "casa: borrar" on public.push_queue for delete using (public.is_household_member(household_id));
  grant select, insert, update, delete on public.push_queue to authenticated;
  -- La función «push» entra como service_role: necesita permiso explícito en estas dos tablas.
  grant select, insert, update, delete on public.push_queue, public.push_subscriptions to service_role;
end $$;

-- Cada minuto: enviar los avisos que tocan.
do $$
begin
  perform cron.unschedule('houserhythm-avisos');
exception when others then null;
end $$;
select cron.schedule(
  'houserhythm-avisos',
  '* * * * *',
  $$ select net.http_post(
       url := 'https://owthgfmvwqbsbgxgggcu.supabase.co/functions/v1/push',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{"run": "due"}'::jsonb,
       timeout_milliseconds := 30000
     ) $$
);
