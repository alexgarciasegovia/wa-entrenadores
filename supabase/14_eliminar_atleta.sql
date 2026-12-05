-- =====================================================================
--  APP ENTRENADORES WA · ELIMINAR UN PERFIL DESACTIVADO DEFINITIVAMENTE
--  Solo admins, solo perfiles desactivados y nunca un admin.
--  Borra su cuenta de acceso, ficha, historial, competiciones, resultados,
--  comentarios, mensajes, elogios y avisos. Sus turnos de entrenador (si
--  los tenía) quedan sin entrenador.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 13_editar_mensajes.sql.
-- =====================================================================

-- Los admins pueden ver y borrar fotos de perfil de otros (para limpiar al eliminar)
create policy "avatares: admin ve" on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and (select public.is_admin()));
create policy "avatares: admin borra" on storage.objects for delete to authenticated
  using (bucket_id = 'avatares' and (select public.is_admin()));

-- Devuelve las fotos de sus mensajes para que la app las borre del almacenamiento
create or replace function public.admin_delete_profile(p_profile uuid) returns text[]
language plpgsql security definer set search_path = public, auth as $$
declare p profiles; photos text[];
begin
  if not public.is_admin() then raise exception 'Solo admins'; end if;
  select * into p from profiles where id = p_profile;
  if not found then raise exception 'Ese perfil no existe'; end if;
  if p.id = public.my_profile_id() then raise exception 'No puedes eliminarte a ti mismo'; end if;
  if p.role = 'admin' then raise exception 'No se puede eliminar a un admin'; end if;
  if p.active then raise exception 'Primero hay que desactivarlo'; end if;

  select coalesce(array_agg(photo_path) filter (where photo_path is not null), '{}') into photos from incidents where created_by = p_profile;

  update assignments set coach_id = null where coach_id = p_profile;
  update assignments set updated_by = null where updated_by = p_profile;
  update workouts set updated_by = null where updated_by = p_profile;
  update special_days set created_by = null where created_by = p_profile;
  update incidents set closed_by = null where closed_by = p_profile;
  update athlete_log set changed_by = null where changed_by = p_profile;
  update club_days set updated_by = null where updated_by = p_profile;
  update competitions set created_by = null where created_by = p_profile;
  update announcements set closed_by = null where closed_by = p_profile;
  delete from notifications where actor_id = p_profile;
  delete from workout_comments where author_id = p_profile;
  delete from club_comments where author_id = p_profile;
  delete from incidents where created_by = p_profile;

  if p.user_id is not null then delete from auth.users where id = p.user_id; end if;
  delete from profiles where id = p_profile;   -- el resto se borra en cascada
  return photos;
end $$;
revoke execute on function public.admin_delete_profile(uuid) from public, anon;
grant execute on function public.admin_delete_profile(uuid) to authenticated;

select 'Eliminar perfiles instalado' as resultado;
