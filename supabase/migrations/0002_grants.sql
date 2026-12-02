-- HouseRhythm · permisos para los usuarios con sesión iniciada
-- En proyectos nuevos de Supabase las tablas creadas por SQL no se exponen solas a la API.
-- Estos GRANT dan acceso a la API; quién ve qué lo siguen decidiendo las reglas RLS de 0001.

grant usage on schema public to authenticated;

grant select, update on public.households to authenticated;
grant select on public.household_users to authenticated;
grant select on public.invites to authenticated;

grant select, insert, update, delete on
  public.members, public.templates, public.routines, public.exceptions, public.commitments,
  public.tasks, public.notes, public.lists, public.products
to authenticated;

grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
