-- =====================================================================
--  APP ENTRENADORES WA · AVISOS DEL CLUB (Mensajes > Avisos)
--  Los admins envían avisos a todos los atletas o a algunos. Llegan a la
--  campana. Duración: normal (se lee y ya), 24 h, 1 semana, 1 mes o
--  permanente (hasta que un admin lo cierra). Mientras está activo, sigue
--  marcado en rojo en la campana y no se puede quitar.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 08_feedback.sql.
-- =====================================================================

create table public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(trim(title)) > 0),
  body       text,
  to_all     boolean not null default false,
  duration   text not null default 'normal' check (duration in ('normal', '24h', '7d', '30d', 'permanent')),
  expires_at timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  closed_by  uuid references public.profiles(id),
  closed_at  timestamptz
);
create table public.announcement_recipients (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  profile_id      uuid not null references public.profiles(id) on delete cascade,
  read_at         timestamptz,
  dismissed_at    timestamptz,
  primary key (announcement_id, profile_id)
);
create index on public.announcement_recipients (profile_id);

-- La fecha de fin se calcula sola según la duración
create or replace function public.trg_announcement_expiry() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.duration is distinct from old.duration then
    new.expires_at := case new.duration when '24h' then new.created_at + interval '24 hours'
      when '7d' then new.created_at + interval '7 days' when '30d' then new.created_at + interval '30 days' else null end;
  end if;
  return new;
end $$;
create trigger announcements_expiry before insert or update on public.announcements for each row execute function public.trg_announcement_expiry();

alter table public.announcements enable row level security;
alter table public.announcement_recipients enable row level security;
create policy "admin avisos" on public.announcements for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()) and created_by is not null);
create policy "admin destinatarios" on public.announcement_recipients for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Mis avisos (para la campana del atleta)
create or replace function public.my_announcements() returns table (
  id uuid, title text, body text, duration text, expires_at timestamptz, created_by uuid, created_at timestamptz,
  closed_at timestamptz, read_at timestamptz, active boolean, unread boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.title, a.body, a.duration, a.expires_at, a.created_by, a.created_at, a.closed_at, r.read_at,
    (a.closed_at is null and (a.expires_at is null or a.expires_at > now())) as active,
    ((a.duration <> 'normal' and a.closed_at is null and (a.expires_at is null or a.expires_at > now())) or r.read_at is null) as unread
  from announcements a join announcement_recipients r on r.announcement_id = a.id
  where r.profile_id = public.my_profile_id() and r.dismissed_at is null
  order by a.created_at desc
  limit 100
$$;

-- Marcar como leído / quitar de mi campana (los activos con duración no se pueden quitar)
create or replace function public.mark_announcements(p_ids uuid[], p_dismiss boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sin sesión'; end if;
  update announcement_recipients r set read_at = coalesce(r.read_at, now()),
    dismissed_at = case when p_dismiss then now() else r.dismissed_at end
  from announcements a
  where a.id = r.announcement_id and r.profile_id = me and (p_ids is null or r.announcement_id = any(p_ids))
    and (not p_dismiss or not (a.duration <> 'normal' and a.closed_at is null and (a.expires_at is null or a.expires_at > now())));
end $$;

revoke execute on function public.my_announcements() from public, anon;
revoke execute on function public.mark_announcements(uuid[], boolean) from public, anon;
revoke execute on function public.trg_announcement_expiry() from public, anon;
grant execute on function public.my_announcements() to authenticated;
grant execute on function public.mark_announcements(uuid[], boolean) to authenticated;

select 'Avisos instalados' as resultado;
