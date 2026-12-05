-- =====================================================================
--  APP ENTRENADORES WA · REVISIÓN (privacidad y rendimiento)
--  No cambia nada de lo que se ve en la app.
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 05_tandas.sql.
-- =====================================================================

-- 1) Emails privados: la app ya no puede leer la columna "email" de otros perfiles.
--    (Cada uno ve el suyo desde su propia sesión; el login sigue usando login_email.)
revoke select on public.profiles from anon, authenticated;
grant select (id, name, color, role, active, user_id, photo_url, created_at, sex, category)
  on public.profiles to authenticated;

-- 2) Reglas de seguridad más rápidas: "¿quién soy?" y "¿soy admin?" se calculan
--    una vez por consulta en vez de una vez por fila.
do $$
declare p record; q text; c text; sql text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where (schemaname = 'public')
       or (schemaname = 'storage' and (policyname like 'incidencias:%' or policyname like 'avatares:%'))
  loop
    q := p.qual; c := p.with_check;
    if q is not null and q !~ 'SELECT (public\.)?(is_admin|my_profile_id)\(\)' then
      q := regexp_replace(q, '(public\.)?(is_admin|my_profile_id)\(\)', '(SELECT public.\2())', 'g');
    end if;
    if c is not null and c !~ 'SELECT (public\.)?(is_admin|my_profile_id)\(\)' then
      c := regexp_replace(c, '(public\.)?(is_admin|my_profile_id)\(\)', '(SELECT public.\2())', 'g');
    end if;
    if q is distinct from p.qual or c is distinct from p.with_check then
      sql := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
      if q is not null then sql := sql || ' using (' || q || ')'; end if;
      if c is not null then sql := sql || ' with check (' || c || ')'; end if;
      execute sql;
    end if;
  end loop;
end $$;

-- 3) Índices para las búsquedas más frecuentes
create index if not exists special_days_date_idx on public.special_days (date);
create index if not exists competition_athletes_group_idx on public.competition_athletes (group_id);
create index if not exists competition_athletes_profile_idx on public.competition_athletes (profile_id);
create index if not exists notifications_unread_idx on public.notifications (profile_id) where read_at is null;
create index if not exists workouts_center_date_idx on public.workouts (center_id, date);

select 'Revisión instalada' as resultado;
