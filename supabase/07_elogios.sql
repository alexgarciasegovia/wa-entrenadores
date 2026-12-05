-- =====================================================================
--  APP ENTRENADORES WA · ELOGIOS ENTRE ATLETAS DEL CLUB
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 06_revision.sql.
-- =====================================================================

-- Ajustes generales (una sola fila)
create table public.app_settings (
  id                  int primary key default 1 check (id = 1),
  compliments_enabled boolean not null default true
);
insert into public.app_settings (id) values (1) on conflict do nothing;
alter table public.app_settings enable row level security;
create policy "ver ajustes" on public.app_settings for select to authenticated using ((select public.my_profile_id()) is not null);
create policy "admin ajustes" on public.app_settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Elogios (los que quiera el admin). text_f vacío = mixto (la misma frase para todos)
create table public.compliments (
  id         uuid primary key default gen_random_uuid(),
  text       text not null check (length(trim(text)) > 0),
  text_f     text,
  sort       int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.compliments enable row level security;
create policy "ver elogios" on public.compliments for select to authenticated using ((select public.my_profile_id()) is not null);
create policy "admin elogios" on public.compliments for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.compliments (text, text_f, sort) values
  ('Estás más fuerte que la radio de un sordo.', null, 1),
  ('¡Qué bonito lo haces, amigo!', '¡Qué bonito lo haces, amiga!', 2);

-- Envíos (para el límite de 1 cada 24 h de cada persona a cada atleta)
create table public.compliment_sends (
  id         uuid primary key default gen_random_uuid(),
  from_id    uuid not null references public.profiles(id) on delete cascade,
  to_id      uuid not null references public.profiles(id) on delete cascade,
  text       text not null,
  created_at timestamptz not null default now()
);
create index on public.compliment_sends (from_id, to_id, created_at desc);
alter table public.compliment_sends enable row level security;
create policy "ver mis envios" on public.compliment_sends for select to authenticated using (from_id = (select public.my_profile_id()));

-- ¿Es atleta del club? (rol atleta, o entrenador con acceso al club)
create or replace function public.is_club_athlete(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = p and active and role <> 'admin'
    and (role = 'athlete' or exists(select 1 from profile_centers where profile_id = p and center_id = 'club')))
$$;

-- Enviar un elogio: comprueba todo y deja el aviso en la campana del atleta
create or replace function public.send_compliment(p_to uuid, p_compliment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); c compliments; sx text; msg text;
begin
  if me is null then raise exception 'Sin sesión'; end if;
  if not (select compliments_enabled from app_settings where id = 1) then raise exception 'Los elogios están desactivados'; end if;
  if not (public.is_admin() or public.is_club_athlete(me)) then raise exception 'Solo atletas del club y admins'; end if;
  if p_to = me or not public.is_club_athlete(p_to) then raise exception 'No se puede enviar a esta persona'; end if;
  if exists(select 1 from compliment_sends where from_id = me and to_id = p_to and created_at > now() - interval '24 hours') then
    raise exception 'Solo puedes enviar un elogio cada 24 h a cada atleta';
  end if;
  select * into c from compliments where id = p_compliment;
  if not found then raise exception 'Ese elogio ya no existe'; end if;
  select sex into sx from profiles where id = p_to;
  msg := case when sx = 'F' and coalesce(trim(c.text_f), '') <> '' then c.text_f else c.text end;
  insert into compliment_sends(from_id, to_id, text) values (me, p_to, msg);
  insert into notifications(profile_id, kind, actor_id, label, body, center_id)
  values (p_to, 'compliment', me, 'Elogio', msg, 'club');
end $$;

revoke execute on function public.is_club_athlete(uuid) from public, anon;
revoke execute on function public.send_compliment(uuid, uuid) from public, anon;
grant execute on function public.is_club_athlete(uuid) to authenticated;
grant execute on function public.send_compliment(uuid, uuid) to authenticated;

select 'Elogios instalados' as resultado;
