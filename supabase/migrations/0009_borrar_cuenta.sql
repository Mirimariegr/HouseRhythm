-- HouseRhythm · borrar mi cuenta
-- Cada persona puede borrar SOLO su propia cuenta (auth.uid()). No hace falta ninguna clave secreta en la app.
--  · Si en la casa quedan otras personas, la casa sigue para ellas: tu ficha se queda (sin cuenta) y lo que creaste también.
--  · Si eres la última persona con cuenta, se borra la casa entera con todos sus datos.
--  · Tus avisos del móvil se borran.

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  h uuid;
  r record;
begin
  if me is null then raise exception 'Necesitas iniciar sesión'; end if;

  for h in select household_id from public.household_users where user_id = me loop
    delete from public.household_users where household_id = h and user_id = me;
    if not exists (select 1 from public.household_users where household_id = h) then
      -- Era la última persona: se va la casa (y en cascada todas sus listas, tareas, etc.).
      delete from public.households where id = h;
    elsif to_regclass('public.members') is not null then
      -- La casa sigue: tu ficha se queda, pero ya no está unida a ninguna cuenta.
      update public.members set data = data - 'userId', updated_at = now()
        where household_id = h and data->>'userId' = me::text;
    end if;
  end loop;

  -- Lo que quede apuntando a tu usuario («creado por») se queda sin autor, para poder borrar la cuenta.
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
      and c.connamespace = 'public'::regnamespace and c.confdeltype <> 'c'
  loop
    execute format('update %s set %I = null where %I = $1', r.tbl, r.col, r.col) using me;
  end loop;

  delete from auth.users where id = me;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
