-- =====================================================================
--  APP ENTRENADORES WA · BORRAR MENSAJES DEFINITIVAMENTE
--  Los admins pueden borrar un mensaje (o incidencia): se borra también
--  su foto y sus avisos en las campanas.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 11_aviso_mensajes.sql.
-- =====================================================================

create policy "incidencias: admin borra foto" on storage.objects for delete to authenticated
  using (bucket_id = 'incidencias' and (select public.is_admin()));

create or replace function public.trg_incident_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where kind = 'message' and ref = old.id::text;
  return old;
end $$;
create trigger incident_deleted after delete on public.incidents
  for each row execute function public.trg_incident_deleted();
revoke execute on function public.trg_incident_deleted() from public, anon;

select 'Borrar mensajes instalado' as resultado;
