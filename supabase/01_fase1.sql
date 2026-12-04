-- =====================================================================
--  APP ENTRENADORES WA · FASE 1
--  Pega TODO este archivo en Supabase > SQL Editor > New query > Run.
--  Se puede ejecutar una sola vez sobre un proyecto vacío.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- CENTROS ----------
create table public.centers (
  id     text primary key,
  name   text not null,
  accent text not null,
  sort   int  not null default 0
);
insert into public.centers (id, name, accent, sort) values
  ('wa',  'WA Training Center',    '#0040A8', 1),
  ('wla', 'Weightlifting Academy', '#C9A227', 2);

-- ---------- PERFILES (entrenadores y admins) ----------
create table public.profiles (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  color      text not null default '#4F8CFF',
  role       text not null default 'coach' check (role in ('admin','coach')),
  active     boolean not null default true,
  user_id    uuid unique references auth.users(id) on delete set null,
  email      text,
  photo_url  text,
  created_at timestamptz not null default now()
);

create table public.profile_centers (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  center_id  text not null references public.centers(id),
  primary key (profile_id, center_id)
);

-- Datos privados de acceso (nadie los lee directamente; solo funciones)
create table public.profile_secrets (
  profile_id    uuid primary key references public.profiles(id) on delete cascade,
  invite_code   text unique,
  pin_hash      text,
  failed_count  int not null default 0,
  locked_until  timestamptz
);

-- ---------- FUNCIONES DE AYUDA ----------
create or replace function public.my_profile_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where user_id = auth.uid() and active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where user_id = auth.uid() and active and role = 'admin')
$$;

create or replace function public.has_center(c text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists(
    select 1 from profiles p join profile_centers pc on pc.profile_id = p.id
    where p.user_id = auth.uid() and p.active and pc.center_id = c)
$$;

create or replace function public.new_invite_code() returns text
language sql volatile set search_path = public, extensions as $$
  select upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8))
$$;

-- Al crear un perfil se le genera su código de invitación
create or replace function public.trg_profile_secret() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profile_secrets(profile_id, invite_code) values (new.id, public.new_invite_code());
  return new;
end $$;
create trigger profile_secret_after_insert after insert on public.profiles
  for each row execute function public.trg_profile_secret();

-- ---------- LOGIN (pantalla de perfiles, sin sesión) ----------
create or replace function public.login_profiles()
returns table(id uuid, name text, color text, photo_url text, has_account boolean, role text)
language sql stable security definer set search_path = public as $$
  select id, name, color, photo_url, user_id is not null, role
  from profiles where active order by role, name
$$;

-- Devuelve el email de acceso SOLO si el PIN es correcto (con bloqueo tras 8 fallos)
create or replace function public.login_email(p_profile uuid, p_pin text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare s profile_secrets; pr profiles;
begin
  select * into pr from profiles where id = p_profile and active and user_id is not null;
  if not found then raise exception 'Perfil no disponible'; end if;
  select * into s from profile_secrets where profile_id = p_profile;
  if s.locked_until is not null and s.locked_until > now() then
    raise exception 'Demasiados intentos. Prueba de nuevo en unos minutos';
  end if;
  if s.pin_hash is null or s.pin_hash <> extensions.crypt(p_pin, s.pin_hash) then
    update profile_secrets set
      failed_count = case when failed_count + 1 >= 8 then 0 else failed_count + 1 end,
      locked_until = case when failed_count + 1 >= 8 then now() + interval '15 minutes' else locked_until end
    where profile_id = p_profile;
    return null;
  end if;
  update profile_secrets set failed_count = 0, locked_until = null where profile_id = p_profile;
  return pr.email;
end $$;

-- Primer acceso: comprobar el código de invitación
create or replace function public.invite_check(p_code text) returns table(id uuid, name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name from profiles p join profile_secrets s on s.profile_id = p.id
  where s.invite_code = upper(trim(p_code)) and p.active and p.user_id is null
$$;

-- Primer acceso: vincular la cuenta recién creada al perfil
create or replace function public.claim_invite(p_code text, p_pin text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if exists(select 1 from profiles where user_id = auth.uid()) then
    raise exception 'Esta cuenta ya está vinculada a un perfil';
  end if;
  select p.id into pid from profiles p join profile_secrets s on s.profile_id = p.id
  where s.invite_code = upper(trim(p_code)) and p.active and p.user_id is null;
  if pid is null then raise exception 'Código de invitación no válido'; end if;
  update profiles set user_id = auth.uid(), email = auth.email() where id = pid;
  update profile_secrets set invite_code = null, failed_count = 0, locked_until = null,
    pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')) where profile_id = pid;
  return pid;
end $$;

-- Tras cambiar la contraseña/PIN en la app
create or replace function public.set_my_pin(p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  update profile_secrets set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf'))
  where profile_id = public.my_profile_id();
end $$;

-- Cambios que cualquier usuario puede hacer en su propio perfil
create or replace function public.update_my_profile(p_color text, p_photo_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set color = coalesce(p_color, color), photo_url = p_photo_url
  where id = public.my_profile_id();
end $$;

-- ---------- ADMIN ----------
create or replace function public.admin_invite_codes()
returns table(profile_id uuid, invite_code text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo admins'; end if;
  return query select s.profile_id, s.invite_code from profile_secrets s;
end $$;

-- Restablecer acceso: borra la cuenta de acceso y genera un código nuevo
create or replace function public.admin_reset_access(p_profile uuid) returns text
language plpgsql security definer set search_path = public, auth as $$
declare old_user uuid; code text;
begin
  if not public.is_admin() then raise exception 'Solo admins'; end if;
  select user_id into old_user from profiles where id = p_profile;
  if old_user = auth.uid() then raise exception 'No puedes restablecer tu propio acceso'; end if;
  update profiles set user_id = null where id = p_profile;
  if old_user is not null then delete from auth.users where id = old_user; end if;
  code := public.new_invite_code();
  update profile_secrets set invite_code = code, pin_hash = null, failed_count = 0, locked_until = null
  where profile_id = p_profile;
  return code;
end $$;

-- ---------- TIPOS DE CLASE ----------
create table public.class_types (
  id        uuid primary key default gen_random_uuid(),
  center_id text not null references public.centers(id),
  name      text not null,
  color     text not null default '#555555',
  sort      int  not null default 0,
  active    boolean not null default true,
  unique (center_id, name)
);

-- ---------- HORARIO BASE (se repite cada semana) ----------
create table public.schedule_template (
  id            uuid primary key default gen_random_uuid(),
  center_id     text not null references public.centers(id),
  weekday       smallint not null check (weekday between 1 and 7), -- 1 = lunes
  start_time    time not null,
  end_time      time not null,
  class_type_id uuid not null references public.class_types(id),
  unique (center_id, weekday, start_time)
);

-- ---------- ASIGNACIONES (franja concreta de un día) ----------
create table public.assignments (
  id            uuid primary key default gen_random_uuid(),
  center_id     text not null references public.centers(id),
  date          date not null,
  start_time    time not null,
  end_time      time not null,
  class_type_id uuid references public.class_types(id),
  coach_id      uuid references public.profiles(id),
  updated_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles(id),
  unique (center_id, date, start_time)
);
create index on public.assignments (date);
create index on public.assignments (coach_id, date);

-- ---------- ENTRENOS (uno por tipo de clase y día) ----------
create table public.workouts (
  id            uuid primary key default gen_random_uuid(),
  center_id     text not null references public.centers(id),
  date          date not null,
  class_type_id uuid not null references public.class_types(id),
  content       text not null default '',
  published     boolean not null default false,
  published_at  timestamptz,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles(id),
  unique (center_id, date, class_type_id)
);

-- =====================================================================
--  SEGURIDAD (RLS): cada uno ve solo lo de sus centros; solo admins editan
-- =====================================================================
alter table public.centers           enable row level security;
alter table public.profiles          enable row level security;
alter table public.profile_centers   enable row level security;
alter table public.profile_secrets   enable row level security;
alter table public.class_types       enable row level security;
alter table public.schedule_template enable row level security;
alter table public.assignments       enable row level security;
alter table public.workouts          enable row level security;

create policy "ver centros"   on public.centers for select to authenticated using (public.my_profile_id() is not null);

create policy "ver perfiles"  on public.profiles for select to authenticated using (public.my_profile_id() is not null);
create policy "admin crea perfiles"  on public.profiles for insert to authenticated with check (public.is_admin());
create policy "admin edita perfiles" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "ver accesos"   on public.profile_centers for select to authenticated using (public.my_profile_id() is not null);
create policy "admin accesos" on public.profile_centers for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- profile_secrets: sin políticas = nadie lo lee desde la app

create policy "ver tipos"   on public.class_types for select to authenticated using (public.has_center(center_id));
create policy "admin tipos" on public.class_types for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "ver horario"   on public.schedule_template for select to authenticated using (public.has_center(center_id));
create policy "admin horario" on public.schedule_template for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "ver asignaciones"   on public.assignments for select to authenticated using (public.has_center(center_id));
create policy "admin asignaciones" on public.assignments for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "ver entrenos" on public.workouts for select to authenticated
  using (public.has_center(center_id) and (published or public.is_admin()));
create policy "admin entrenos" on public.workouts for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Permisos de las funciones
revoke execute on all functions in schema public from public, anon;
grant execute on function public.login_profiles()            to anon, authenticated;
grant execute on function public.login_email(uuid, text)     to anon, authenticated;
grant execute on function public.invite_check(text)          to anon, authenticated;
grant execute on function public.claim_invite(text, text)    to authenticated;
grant execute on function public.set_my_pin(text)            to authenticated;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.admin_invite_codes()        to authenticated;
grant execute on function public.admin_reset_access(uuid)    to authenticated;
grant execute on function public.my_profile_id()             to authenticated;
grant execute on function public.is_admin()                  to authenticated;
grant execute on function public.has_center(text)            to authenticated;

-- =====================================================================
--  DATOS INICIALES
-- =====================================================================
insert into public.profiles (name, color, role) values
  ('Yosua', '#E53935', 'admin'),
  ('Álex',  '#1E88E5', 'admin');

insert into public.class_types (center_id, name, color, sort) values
  ('wa', 'Endurance',      '#D9822B', 1),
  ('wa', 'Full Body',      '#A24BCF', 2),
  ('wa', 'Functional',     '#6BA539', 3),
  ('wa', 'Hybrid',         '#2E9BD6', 4),
  ('wa', 'Open Gym',       '#6B7280', 5),
  ('wa', 'Especial WOD',   '#E53935', 6),
  ('wa', 'Team Funcional', '#9CCC3C', 7),
  ('wla', 'HALTEROFILIA', '#C9A227', 0),
  ('wla', 'SNATCH',   '#F59E0B', 1),
  ('wla', 'CLEAN',    '#3B82F6', 2),
  ('wla', 'JERK',     '#EF4444', 3),
  ('wla', 'SORPRESA', '#A855F7', 4),
  ('wla', 'OPEN',     '#6B7280', 5),
  ('wla', 'LEGACY',   '#14B8A6', 6);

-- Horario base de WA Training Center (de la imagen del horario)
with slots(weekday, st, en, tipo) as (values
  (1,'07:00','08:00','Full Body'),(2,'07:00','08:00','Functional'),(3,'07:00','08:00','Hybrid'),(4,'07:00','08:00','Endurance'),(5,'07:00','08:00','Hybrid'),
  (1,'08:10','09:10','Hybrid'),(2,'08:10','09:10','Endurance'),(3,'08:10','09:10','Functional'),(4,'08:10','09:10','Full Body'),(5,'08:10','09:10','Functional'),
  (1,'09:20','10:20','Endurance'),(2,'09:20','10:20','Hybrid'),(3,'09:20','10:20','Full Body'),(4,'09:20','10:20','Functional'),(5,'09:20','10:20','Hybrid'),
  (1,'10:30','12:00','Open Gym'),(2,'10:30','12:00','Open Gym'),(3,'10:30','12:00','Open Gym'),(4,'10:30','12:00','Open Gym'),(5,'10:30','12:00','Open Gym'),
  (1,'12:00','13:00','Hybrid'),(2,'12:00','13:00','Functional'),(3,'12:00','13:00','Hybrid'),(4,'12:00','13:00','Full Body'),(5,'12:00','13:00','Endurance'),
  (1,'13:00','14:00','Open Gym'),(2,'13:00','14:00','Open Gym'),(3,'13:00','14:00','Open Gym'),(4,'13:00','14:00','Open Gym'),(5,'13:00','14:00','Open Gym'),
  (1,'14:00','15:00','Functional'),(2,'14:00','15:00','Hybrid'),(3,'14:00','15:00','Endurance'),(4,'14:00','15:00','Functional'),(5,'14:00','15:00','Full Body'),
  (1,'15:00','16:00','Open Gym'),(2,'15:00','16:00','Open Gym'),(3,'15:00','16:00','Open Gym'),(4,'15:00','16:00','Open Gym'),(5,'15:00','16:00','Open Gym'),
  (1,'16:00','17:00','Full Body'),(2,'16:00','17:00','Functional'),(3,'16:00','17:00','Hybrid'),(4,'16:00','17:00','Functional'),(5,'16:00','17:00','Endurance'),
  (1,'17:10','18:10','Hybrid'),(2,'17:10','18:10','Full Body'),(3,'17:10','18:10','Endurance'),(4,'17:10','18:10','Hybrid'),(5,'17:10','18:10','Functional'),
  (1,'18:20','19:20','Functional'),(2,'18:20','19:20','Hybrid'),(3,'18:20','19:20','Full Body'),(4,'18:20','19:20','Endurance'),(5,'18:20','19:20','Hybrid'),
  (1,'19:30','20:30','Hybrid'),(2,'19:30','20:30','Endurance'),(3,'19:30','20:30','Functional'),(4,'19:30','20:30','Full Body'),(5,'19:30','20:30','Open Gym'),
  (1,'20:30','21:30','Endurance'),(2,'20:30','21:30','Full Body'),(3,'20:30','21:30','Functional'),(4,'20:30','21:30','Hybrid'),
  (6,'09:30','11:00','Team Funcional'),(6,'11:30','13:00','Team Funcional')
)
insert into public.schedule_template (center_id, weekday, start_time, end_time, class_type_id)
select 'wa', s.weekday, s.st::time, s.en::time, ct.id
from slots s join public.class_types ct on ct.center_id = 'wa' and ct.name = s.tipo;

-- Horario base de Weightlifting Academy (L-V 10 franjas; sábado Legacy 10:00-12:00).
-- El tipo del día (SNATCH, CLEAN...) se cambia desde la app al asignar.
with s(st,en,tipo) as (values
  ('08:15','09:15','OPEN'),('09:30','10:30','HALTEROFILIA'),('10:45','11:45','HALTEROFILIA'),
  ('12:00','13:00','HALTEROFILIA'),('13:15','14:15','HALTEROFILIA'),('15:15','16:15','OPEN'),
  ('16:30','17:30','HALTEROFILIA'),('17:45','18:45','HALTEROFILIA'),('19:00','20:00','HALTEROFILIA'),
  ('20:15','21:15','HALTEROFILIA'))
insert into public.schedule_template (center_id, weekday, start_time, end_time, class_type_id)
select 'wla', d, s.st::time, s.en::time, ct.id
from s cross join generate_series(1,5) d join public.class_types ct on ct.center_id='wla' and ct.name=s.tipo;
insert into public.schedule_template (center_id, weekday, start_time, end_time, class_type_id)
select 'wla', 6, '10:00', '12:00', id from public.class_types where center_id='wla' and name='LEGACY';

-- Códigos de invitación de los admins (aparecen abajo al ejecutar)
select p.name, s.invite_code from public.profiles p join public.profile_secrets s on s.profile_id = p.id;
