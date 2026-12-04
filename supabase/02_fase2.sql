-- =====================================================================
--  APP ENTRENADORES WA · FASE 2
--  Días especiales, comentarios en los entrenos e incidencias (con foto).
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 01_fase1.sql.
-- =====================================================================

-- ---------- DÍAS ESPECIALES ----------
-- kind = 'closed'  -> día cerrado/festivo (motivo obligatorio, no cuenta horas)
-- kind = 'special' -> horario especial: las clases del día son las de "assignments" de esa fecha
create table public.special_days (
  center_id  text not null references public.centers(id),
  date       date not null,
  kind       text not null check (kind in ('closed','special')),
  reason     text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (center_id, date),
  check (kind <> 'closed' or coalesce(trim(reason), '') <> '')
);
alter table public.special_days enable row level security;
create policy "ver dias especiales"   on public.special_days for select to authenticated using (public.has_center(center_id));
create policy "admin dias especiales" on public.special_days for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- COMENTARIOS EN LOS ENTRENOS ----------
create table public.workout_comments (
  id         uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts(id) on delete cascade,
  author_id  uuid not null references public.profiles(id),
  body       text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index on public.workout_comments (workout_id, created_at);
alter table public.workout_comments enable row level security;

create or replace function public.workout_center(w uuid) returns text
language sql stable security definer set search_path = public as $$
  select center_id from workouts where id = w and published
$$;
grant execute on function public.workout_center(uuid) to authenticated;

create policy "ver comentarios" on public.workout_comments for select to authenticated
  using (public.has_center(public.workout_center(workout_id)));
create policy "crear comentario" on public.workout_comments for insert to authenticated
  with check (author_id = public.my_profile_id() and public.has_center(public.workout_center(workout_id)));
create policy "editar mi comentario" on public.workout_comments for update to authenticated
  using (author_id = public.my_profile_id()) with check (author_id = public.my_profile_id());
create policy "borrar mi comentario" on public.workout_comments for delete to authenticated
  using (author_id = public.my_profile_id());

-- ---------- INCIDENCIAS ----------
create table public.incidents (
  id          uuid primary key default gen_random_uuid(),
  center_id   text not null references public.centers(id),
  title       text not null check (length(trim(title)) > 0),
  description text,
  priority    text not null check (priority in ('muy_alta','alta','media','baja')),
  photo_path  text,
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now(),
  status      text not null default 'open' check (status in ('open','closed')),
  resolution  text,
  closed_by   uuid references public.profiles(id),
  closed_at   timestamptz
);
create index on public.incidents (center_id, status, created_at desc);
alter table public.incidents enable row level security;
create policy "ver incidencias" on public.incidents for select to authenticated using (public.has_center(center_id));
create policy "crear incidencia" on public.incidents for insert to authenticated
  with check (created_by = public.my_profile_id() and public.has_center(center_id) and status = 'open');
create policy "admin gestiona incidencias" on public.incidents for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admin borra incidencias" on public.incidents for delete to authenticated using (public.is_admin());

-- ---------- FOTOS DE INCIDENCIAS (Storage privado) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('incidencias', 'incidencias', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "incidencias: subir foto" on storage.objects for insert to authenticated
  with check (bucket_id = 'incidencias' and public.has_center((storage.foldername(name))[1]));
create policy "incidencias: ver foto" on storage.objects for select to authenticated
  using (bucket_id = 'incidencias' and public.has_center((storage.foldername(name))[1]));

select 'Fase 2 instalada' as resultado;
