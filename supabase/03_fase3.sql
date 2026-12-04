-- =====================================================================
--  APP ENTRENADORES WA · FASE 3
--  Club competición Weightlifting Academy (atletas), competiciones,
--  ficha de atleta con historial, resultados y avisos (campana).
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 02_fase2.sql.
-- =====================================================================

-- ---------- NUEVO SECTOR ----------
insert into public.centers (id, name, accent, sort)
values ('club', 'Club competición Weightlifting Academy', '#00676A', 3)
on conflict (id) do nothing;

-- ---------- ROL ATLETA + datos visibles para el equipo ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','coach','athlete'));
alter table public.profiles add column if not exists sex text check (sex in ('M','F'));
alter table public.profiles add column if not exists category text;

-- El club ve el horario y los entrenos de Weightlifting Academy (solo lectura)
create or replace function public.can_see(c text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_center(c) or (c = 'wla' and public.has_center('club'))
$$;

drop policy if exists "ver tipos" on public.class_types;
create policy "ver tipos" on public.class_types for select to authenticated using (public.can_see(center_id));
drop policy if exists "ver horario" on public.schedule_template;
create policy "ver horario" on public.schedule_template for select to authenticated using (public.can_see(center_id));
drop policy if exists "ver asignaciones" on public.assignments;
create policy "ver asignaciones" on public.assignments for select to authenticated using (public.can_see(center_id));
drop policy if exists "ver dias especiales" on public.special_days;
create policy "ver dias especiales" on public.special_days for select to authenticated using (public.can_see(center_id));
drop policy if exists "ver entrenos" on public.workouts;
create policy "ver entrenos" on public.workouts for select to authenticated
  using (public.can_see(center_id) and (published or public.is_admin()));

-- El atleta cambia su sexo y categoría
create or replace function public.update_my_athlete(p_sex text, p_category text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set sex = p_sex, category = p_category where id = public.my_profile_id();
end $$;

-- ---------- FICHA PRIVADA DEL ATLETA (solo él y los admins) ----------
create table public.athlete_stats (
  profile_id  uuid primary key references public.profiles(id) on delete cascade,
  bodyweight  numeric(5,2),
  snatch_rm   numeric(5,1),
  cj_rm       numeric(5,1),
  updated_at  timestamptz not null default now()
);
alter table public.athlete_stats enable row level security;
create policy "ver mi ficha" on public.athlete_stats for select to authenticated
  using (profile_id = public.my_profile_id() or public.is_admin());
create policy "crear mi ficha" on public.athlete_stats for insert to authenticated
  with check (profile_id = public.my_profile_id() or public.is_admin());
create policy "editar mi ficha" on public.athlete_stats for update to authenticated
  using (profile_id = public.my_profile_id() or public.is_admin())
  with check (profile_id = public.my_profile_id() or public.is_admin());

-- Historial: cada vez que se guarda un cambio de peso o RM
create table public.athlete_log (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  field      text not null check (field in ('bodyweight','snatch_rm','cj_rm')),
  old_value  numeric,
  new_value  numeric,
  changed_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.athlete_log (profile_id, created_at desc);
alter table public.athlete_log enable row level security;
create policy "ver mi historial" on public.athlete_log for select to authenticated
  using (profile_id = public.my_profile_id() or public.is_admin());
create policy "borrar de mi historial" on public.athlete_log for delete to authenticated
  using (profile_id = public.my_profile_id() or public.is_admin());

create or replace function public.trg_athlete_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare o athlete_stats;
begin
  if tg_op = 'UPDATE' then o := old; end if;
  if new.bodyweight is distinct from o.bodyweight and new.bodyweight is not null then
    insert into athlete_log(profile_id, field, old_value, new_value, changed_by) values (new.profile_id, 'bodyweight', o.bodyweight, new.bodyweight, public.my_profile_id());
  end if;
  if new.snatch_rm is distinct from o.snatch_rm and new.snatch_rm is not null then
    insert into athlete_log(profile_id, field, old_value, new_value, changed_by) values (new.profile_id, 'snatch_rm', o.snatch_rm, new.snatch_rm, public.my_profile_id());
  end if;
  if new.cj_rm is distinct from o.cj_rm and new.cj_rm is not null then
    insert into athlete_log(profile_id, field, old_value, new_value, changed_by) values (new.profile_id, 'cj_rm', o.cj_rm, new.cj_rm, public.my_profile_id());
  end if;
  return new;
end $$;
create trigger athlete_stats_log after insert or update on public.athlete_stats
  for each row execute function public.trg_athlete_log();

-- ---------- ENTRENO DEL CLUB (extra de competición por día) ----------
create table public.club_days (
  date         date primary key,
  extra        text not null default '',
  notes        text not null default '',
  published    boolean not null default false,
  published_at timestamptz,
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles(id)
);
alter table public.club_days enable row level security;
create policy "ver extra club" on public.club_days for select to authenticated
  using (public.is_admin() or (published and public.has_center('club')));
create policy "admin extra club" on public.club_days for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Comentarios de los atletas: públicos (equipo) o privados (solo admins)
create table public.club_comments (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  author_id  uuid not null references public.profiles(id),
  body       text not null check (length(trim(body)) > 0),
  visibility text not null default 'public' check (visibility in ('public','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index on public.club_comments (date, created_at);
alter table public.club_comments enable row level security;
create policy "ver comentarios club" on public.club_comments for select to authenticated
  using (public.is_admin() or author_id = public.my_profile_id() or (visibility = 'public' and public.has_center('club')));
create policy "crear comentario club" on public.club_comments for insert to authenticated
  with check (author_id = public.my_profile_id() and public.has_center('club'));
create policy "editar mi comentario club" on public.club_comments for update to authenticated
  using (author_id = public.my_profile_id()) with check (author_id = public.my_profile_id());
create policy "borrar mi comentario club" on public.club_comments for delete to authenticated
  using (author_id = public.my_profile_id());

-- ---------- COMPETICIONES ----------
create table public.competitions (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  time       time,
  name       text not null check (length(trim(name)) > 0),
  kind       text,
  location   text,
  notes      text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.competitions (date);
create table public.competition_athletes (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  profile_id     uuid not null references public.profiles(id) on delete cascade,
  primary key (competition_id, profile_id)
);
alter table public.competitions enable row level security;
alter table public.competition_athletes enable row level security;
create policy "ver competiciones" on public.competitions for select to authenticated using (public.has_center('club'));
create policy "admin competiciones" on public.competitions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "ver participantes" on public.competition_athletes for select to authenticated using (public.has_center('club'));
create policy "admin participantes" on public.competition_athletes for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Resultados (3 intentos de arrancada y 3 de dos tiempos): solo el atleta y los admins
create table public.competition_results (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  profile_id     uuid not null references public.profiles(id) on delete cascade,
  attempts       jsonb not null default '{}'::jsonb,
  updated_at     timestamptz not null default now(),
  primary key (competition_id, profile_id)
);
alter table public.competition_results enable row level security;

create or replace function public.can_fill_result(c uuid, p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (p = public.my_profile_id() and exists(
    select 1 from competition_athletes ca join competitions co on co.id = ca.competition_id
    where ca.competition_id = c and ca.profile_id = p and co.date <= (now() at time zone 'Europe/Madrid')::date))
$$;
create policy "ver resultados" on public.competition_results for select to authenticated
  using (profile_id = public.my_profile_id() or public.is_admin());
create policy "poner resultados" on public.competition_results for insert to authenticated
  with check (public.can_fill_result(competition_id, profile_id));
create policy "editar resultados" on public.competition_results for update to authenticated
  using (public.can_fill_result(competition_id, profile_id)) with check (public.can_fill_result(competition_id, profile_id));
create policy "borrar resultados" on public.competition_results for delete to authenticated
  using (profile_id = public.my_profile_id() or public.is_admin());

-- ---------- CAMPANA (avisos personales) ----------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind       text not null,
  actor_id   uuid references public.profiles(id),
  label      text,
  body       text,
  center_id  text references public.centers(id),
  date       date,
  ref        text,
  private    boolean not null default false,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index on public.notifications (profile_id, created_at desc);
alter table public.notifications enable row level security;
create policy "ver mis avisos" on public.notifications for select to authenticated using (profile_id = public.my_profile_id());
create policy "marcar mis avisos" on public.notifications for update to authenticated
  using (profile_id = public.my_profile_id()) with check (profile_id = public.my_profile_id());
create policy "borrar mis avisos" on public.notifications for delete to authenticated using (profile_id = public.my_profile_id());

-- Aviso a los admins con cada comentario en un entreno (WA, WLA)
create or replace function public.trg_notify_workout_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare w workouts; tname text;
begin
  select * into w from workouts where id = new.workout_id;
  select name into tname from class_types where id = w.class_type_id;
  insert into notifications(profile_id, kind, actor_id, label, body, center_id, date, ref)
  select p.id, 'comment', new.author_id, tname, new.body, w.center_id, w.date, w.class_type_id::text
  from profiles p where p.role = 'admin' and p.active and p.id <> new.author_id;
  return new;
end $$;
create trigger workout_comment_notify after insert on public.workout_comments
  for each row execute function public.trg_notify_workout_comment();

-- ... y en el entreno del club (también los privados)
create or replace function public.trg_notify_club_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications(profile_id, kind, actor_id, label, body, center_id, date, private)
  select p.id, 'comment', new.author_id, 'Entreno del club', new.body, 'club', new.date, new.visibility = 'private'
  from profiles p where p.role = 'admin' and p.active and p.id <> new.author_id;
  return new;
end $$;
create trigger club_comment_notify after insert on public.club_comments
  for each row execute function public.trg_notify_club_comment();

-- ---------- PERMISOS DE LAS FUNCIONES ----------
revoke execute on function public.can_see(text) from public, anon;
revoke execute on function public.update_my_athlete(text, text) from public, anon;
revoke execute on function public.can_fill_result(uuid, uuid) from public, anon;
revoke execute on function public.trg_athlete_log() from public, anon;
revoke execute on function public.trg_notify_workout_comment() from public, anon;
revoke execute on function public.trg_notify_club_comment() from public, anon;
grant execute on function public.can_see(text) to authenticated;
grant execute on function public.update_my_athlete(text, text) to authenticated;
grant execute on function public.can_fill_result(uuid, uuid) to authenticated;

select 'Fase 3 instalada' as resultado;
