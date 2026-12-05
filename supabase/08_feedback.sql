-- =====================================================================
--  APP ENTRENADORES WA · FEEDBACK DEL CLUB
--  En el club, las incidencias se llaman "Feedback": tienen categoría
--  (App / Club) y pueden ser privadas (solo el autor y los admins).
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 07_elogios.sql.
-- =====================================================================

alter table public.incidents add column if not exists category text check (category in ('app', 'club'));
alter table public.incidents add column if not exists private boolean not null default false;

-- Las privadas solo las ven su autor y los admins
alter policy "ver incidencias" on public.incidents
  using (public.has_center(center_id) and (not private or created_by = (select public.my_profile_id()) or (select public.is_admin())));

-- Y lo mismo con su foto (la función mira la incidencia aunque el usuario no pueda verla)
create or replace function public.private_incident_photo(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from incidents i where i.photo_path = p and i.private
    and i.created_by is distinct from public.my_profile_id() and not public.is_admin())
$$;
revoke execute on function public.private_incident_photo(text) from public, anon;
grant execute on function public.private_incident_photo(text) to authenticated;
alter policy "incidencias: ver foto" on storage.objects
  using (bucket_id = 'incidencias' and public.has_center((storage.foldername(name))[1]) and not public.private_incident_photo(name));

select 'Feedback instalado' as resultado;
