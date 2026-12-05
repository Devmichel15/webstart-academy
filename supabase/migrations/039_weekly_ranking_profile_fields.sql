-- ═══════════════════════════════════════════════════════════════
-- WebStart Academy — 039_weekly_ranking_profile_fields.sql
--
-- A classificação passou a mostrar apenas o top 10 DESTA SEMANA.
-- O front precisa de `username` e `photo_url` para ligar cada entrada ao
-- perfil público e mostrar o avatar, tal como o resto da plataforma.
--
-- A função de 017 continuava a devolver só `name`, `lessons_completed`,
-- `streak`, `points`, `is_current_user` e `has_public_profile`. Aqui
-- recria-se a função com os dois campos extra, sem alterar a ordenação,
-- o filtro de visibilidade nem o limite.
-- ═══════════════════════════════════════════════════════════════

drop function if exists public.get_weekly_ranking(integer);

create function public.get_weekly_ranking(p_limit integer default 10)
returns table (
  rank bigint,
  name text,
  username text,
  photo_url text,
  lessons_completed bigint,
  streak integer,
  points bigint,
  is_current_user boolean,
  has_public_profile boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with current_profile as (
    select coalesce(
      (select p.id from public.profiles p where p.auth_user_id = auth.uid() limit 1),
      auth.uid()
    ) as id
  ),
  scores as (
    select
      p.id,
      p.name,
      p.username,
      p.photo_url,
      p.is_public,
      not public.is_incomplete_profile_name(p.name) as has_name,
      coalesce(count(distinct lp.lesson_id) filter (
        where lp.completed and lp.completed_at >= date_trunc('week', now())
      ), 0)::bigint as lessons_completed,
      coalesce(p.streak, 0)::integer as streak,
      max(lp.completed_at) filter (
        where lp.completed and lp.completed_at >= date_trunc('week', now())
      ) as latest_completion_at,
      min(lp.completed_at) filter (
        where lp.completed and lp.completed_at >= date_trunc('week', now())
      ) as first_completion_at,
      p.created_at,
      (p.id = (select id from current_profile)) as is_current_user
    from public.profiles p
    left join public.lesson_progress lp on lp.user_id = p.id
    where p.is_public or p.id = (select id from current_profile)
    group by p.id, p.name, p.username, p.photo_url, p.streak, p.created_at, p.is_public
  ),
  ranked as (
    select
      row_number() over (
        order by
          (lessons_completed * 10 + streak * 2) desc,
          streak desc,
          first_completion_at asc nulls last,
          created_at asc
      ) as rank,
      case
        when not has_name then 'Aluno anónimo'
        else name
      end as name,
      username,
      photo_url,
      lessons_completed,
      streak,
      (lessons_completed * 10 + streak * 2)::bigint as points,
      is_current_user,
      (has_name and is_public) as has_public_profile
    from scores
  )
  select ranked.rank, ranked.name, ranked.username, ranked.photo_url,
         ranked.lessons_completed, ranked.streak, ranked.points,
         ranked.is_current_user, ranked.has_public_profile
  from ranked
  where ranked.rank <= greatest(1, least(coalesce(p_limit, 10), 100))
     or ranked.is_current_user;
$$;

revoke all on function public.get_weekly_ranking(integer) from public, anon;
grant execute on function public.get_weekly_ranking(integer) to authenticated;
