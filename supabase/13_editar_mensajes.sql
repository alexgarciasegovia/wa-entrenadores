-- =====================================================================
--  APP ENTRENADORES WA · EDITAR MIS MENSAJES
--  El autor puede editar su mensaje (o incidencia) mientras está abierto.
--  Queda marcado como "Editado" con la fecha.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 12_borrar_mensajes.sql.
-- =====================================================================

alter table public.incidents add column if not exists edited_at timestamptz;

create or replace function public.edit_my_incident(p_id uuid, p_title text, p_description text, p_priority text, p_category text, p_private boolean)
returns void language plpgsql security definer set search_path = public as $$
declare i incidents;
begin
  select * into i from incidents where id = p_id;
  if not found or i.created_by is distinct from public.my_profile_id() then raise exception 'Solo puedes editar tus mensajes'; end if;
  if i.status <> 'open' then raise exception 'Este mensaje ya está cerrado'; end if;
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception 'Escribe un título'; end if;
  update incidents set title = trim(p_title), description = nullif(trim(coalesce(p_description, '')), ''), priority = p_priority,
    category = case when i.center_id = 'club' then p_category else category end,
    private = case when i.center_id = 'club' then coalesce(p_private, false) else private end,
    edited_at = now()
  where id = p_id;
  -- el aviso de la campana de los admins muestra el texto nuevo
  update notifications set label = trim(p_title), body = nullif(trim(coalesce(p_description, '')), ''), private = coalesce(p_private, false)
  where kind = 'message' and ref = p_id::text;
end $$;
revoke execute on function public.edit_my_incident(uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.edit_my_incident(uuid, text, text, text, text, boolean) to authenticated;

select 'Editar mensajes instalado' as resultado;
