-- =====================================================================
--  APP ENTRENADORES WA · ENTRENADORES EN EL EQUIPO DEL CLUB
--  Ficha pública de cada admin/entrenador (la ve todo el club) y elogios
--  también para ellos.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 09_avisos.sql.
-- =====================================================================

create table public.coach_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  bio        text check (length(bio) <= 200),
  specialty  text check (length(specialty) <= 80),
  since_year int check (since_year between 1950 and 2100),
  phone      text check (length(phone) <= 30),
  snatch_rm  numeric(5,1) check (snatch_rm between 0 and 400),
  cj_rm      numeric(5,1) check (cj_rm between 0 and 400),
  updated_at timestamptz not null default now()
);
alter table public.coach_profiles enable row level security;
create policy "ver fichas entrenador" on public.coach_profiles for select to authenticated using ((select public.my_profile_id()) is not null);
create policy "mi ficha entrenador" on public.coach_profiles for insert to authenticated
  with check (profile_id = (select public.my_profile_id()) and (select public.is_admin()));
create policy "editar mi ficha entrenador" on public.coach_profiles for update to authenticated
  using (profile_id = (select public.my_profile_id())) with check (profile_id = (select public.my_profile_id()) and (select public.is_admin()));

-- Elogios: ahora también se pueden enviar a los entrenadores (admins)
create or replace function public.send_compliment(p_to uuid, p_compliment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); c compliments; sx text; msg text;
begin
  if me is null then raise exception 'Sin sesión'; end if;
  if not (select compliments_enabled from app_settings where id = 1) then raise exception 'Los elogios están desactivados'; end if;
  if not (public.is_admin() or public.is_club_athlete(me)) then raise exception 'Solo atletas del club y admins'; end if;
  if p_to = me or not (public.is_club_athlete(p_to) or exists(select 1 from profiles where id = p_to and active and role = 'admin')) then
    raise exception 'No se puede enviar a esta persona';
  end if;
  if exists(select 1 from compliment_sends where from_id = me and to_id = p_to and created_at > now() - interval '24 hours') then
    raise exception 'Solo puedes enviar un elogio cada 24 h a cada persona';
  end if;
  select * into c from compliments where id = p_compliment;
  if not found then raise exception 'Ese elogio ya no existe'; end if;
  select sex into sx from profiles where id = p_to;
  msg := case when sx = 'F' and coalesce(trim(c.text_f), '') <> '' then c.text_f else c.text end;
  insert into compliment_sends(from_id, to_id, text) values (me, p_to, msg);
  insert into notifications(profile_id, kind, actor_id, label, body, center_id)
  values (p_to, 'compliment', me, 'Elogio', msg, 'club');
end $$;

select 'Entrenadores instalados' as resultado;
