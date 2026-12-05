-- =====================================================================
--  APP ENTRENADORES WA · AVISO A LOS ADMINS CON CADA MENSAJE DEL BUZÓN
--  Cada mensaje nuevo en el Buzón del club llega a la campana de los admins.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 10_entrenadores.sql.
-- =====================================================================

create or replace function public.trg_notify_club_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.center_id = 'club' then
    insert into notifications(profile_id, kind, actor_id, label, body, center_id, ref, private)
    select p.id, 'message', new.created_by, new.title, new.description, 'club', new.id::text, new.private
    from profiles p where p.role = 'admin' and p.active and p.id <> new.created_by;
  end if;
  return new;
end $$;
create trigger club_message_notify after insert on public.incidents
  for each row execute function public.trg_notify_club_message();
revoke execute on function public.trg_notify_club_message() from public, anon;

select 'Aviso de mensajes instalado' as resultado;
