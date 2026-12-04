-- =====================================================================
--  APP ENTRENADORES WA · FOTO DE PERFIL Y NOMBRE
--  Cada usuario puede poner su foto y cambiarse el nombre.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 03_fase3.sql.
-- =====================================================================

-- Fotos de perfil: bucket público (se ven también en la pantalla de inicio)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Cada uno solo sube / borra dentro de su carpeta (su id de perfil)
create policy "avatares: subir la mía" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = public.my_profile_id()::text);
create policy "avatares: ver la mía" on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = public.my_profile_id()::text);
create policy "avatares: borrar la mía" on storage.objects for delete to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = public.my_profile_id()::text);

-- Color y foto: la foto solo puede ser una de la carpeta propia en "avatares"
create or replace function public.update_my_profile(p_color text, p_photo_url text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sin sesión'; end if;
  if p_photo_url is not null and p_photo_url not like '%/storage/v1/object/public/avatares/' || me::text || '/%' then
    raise exception 'Foto no válida';
  end if;
  update profiles set color = coalesce(p_color, color), photo_url = p_photo_url where id = me;
end $$;

-- Cambiar mi nombre
create or replace function public.update_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_name is null or length(trim(p_name)) = 0 or length(trim(p_name)) > 40 then
    raise exception 'El nombre debe tener entre 1 y 40 caracteres';
  end if;
  update profiles set name = trim(p_name) where id = public.my_profile_id();
end $$;

revoke execute on function public.update_my_profile(text, text) from public, anon;
revoke execute on function public.update_my_name(text) from public, anon;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.update_my_name(text) to authenticated;

select 'Foto y nombre instalados' as resultado;
