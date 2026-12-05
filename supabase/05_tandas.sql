-- =====================================================================
--  APP ENTRENADORES WA · TEMPORADAS Y TANDAS DE COMPETICIÓN
--  Ejecutar UNA vez en Supabase > SQL Editor, después de 04_foto_nombre.sql.
-- =====================================================================

-- Temporada (en halterofilia = el año)
alter table public.competitions add column if not exists season int;
update public.competitions set season = extract(year from date)::int where season is null;
alter table public.competitions alter column season set not null;

-- Tandas de cada competición
create table public.competition_groups (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  name           text not null check (length(trim(name)) > 0),
  date           date,
  weigh_in       time,
  start_time     time,
  created_at     timestamptz not null default now()
);
create index on public.competition_groups (competition_id);
alter table public.competition_groups enable row level security;
create policy "ver tandas" on public.competition_groups for select to authenticated using (public.has_center('club'));
create policy "admin tandas" on public.competition_groups for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Cada participante va en una tanda. La clave (competición, atleta) impide estar en dos tandas de la misma competición.
alter table public.competition_athletes add column if not exists group_id uuid references public.competition_groups(id) on delete cascade;

-- Se pueden poner resultados desde el día de su tanda (o de la competición)
create or replace function public.can_fill_result(c uuid, p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (p = public.my_profile_id() and exists(
    select 1 from competition_athletes ca
    join competitions co on co.id = ca.competition_id
    left join competition_groups g on g.id = ca.group_id
    where ca.competition_id = c and ca.profile_id = p
      and coalesce(g.date, co.date) <= (now() at time zone 'Europe/Madrid')::date))
$$;

select 'Tandas instaladas' as resultado;
