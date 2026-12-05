-- Etapa 1: onboarding obrigatório, plano persistido e reforço de RLS.

BEGIN;

create table if not exists public.onboarding (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  display_name text,
  objetivo text check (objetivo is null or objetivo in ('Desenvolvimento Web','Dev mobile','Cibersegurança')),
  nivel text check (nivel is null or nivel in ('Nunca programei antes','Estou iniciando','Já comecei, mas deixei','Já tenho experiência')),
  bloqueios text[] not null default '{}',
  tempo_diario text check (tempo_diario is null or tempo_diario in ('Até 30 minutos','1 hora','Mais de 1 hora')),
  hora_estudo text,
  foguinho_dias integer check (foguinho_dias is null or foguinho_dias in (7,14,30,50)),
  status text not null default 'in_progress' check (status in ('in_progress','completed')),
  passo_atual integer not null default 1 check (passo_atual between 1 and 8),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.onboarding
  add column if not exists timezone text not null default 'Africa/Luanda';

create table if not exists public.plano_estudos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  foguinho_dias integer not null check (foguinho_dias in (7,14,30,50)),
  iniciado_em timestamptz not null default now(),
  status text not null default 'active' check (status in ('active','paused','completed','expanding')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.plano_dias (
  id uuid primary key default gen_random_uuid(),
  plano_id uuid not null references public.plano_estudos(id) on delete cascade,
  numero_dia integer not null check (numero_dia >= 1),
  unique (plano_id, numero_dia)
);

create table if not exists public.plano_itens (
  id uuid primary key default gen_random_uuid(),
  dia_id uuid not null references public.plano_dias(id) on delete cascade,
  aula_id text not null,
  tipo text not null default 'video' check (tipo in ('video','exercicio')),
  ordem integer not null default 1,
  status text not null default 'pending' check (status in ('pending','completed')),
  concluido_em timestamptz
);

create index if not exists plano_estudos_user_idx on public.plano_estudos(user_id, status);
create index if not exists plano_dias_plano_idx on public.plano_dias(plano_id, numero_dia);
create index if not exists plano_itens_dia_idx on public.plano_itens(dia_id, ordem);

alter table public.onboarding enable row level security;
alter table public.plano_estudos enable row level security;
alter table public.plano_dias enable row level security;
alter table public.plano_itens enable row level security;

create or replace function public.onboarding_completed(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.onboarding o
    where o.user_id = p_profile_id
      and o.status = 'completed'
  );
$$;

revoke all on function public.onboarding_completed(uuid) from public, anon;
grant execute on function public.onboarding_completed(uuid) to authenticated;

drop policy if exists "onboarding_own" on public.onboarding;
create policy "onboarding_own"
  on public.onboarding for all to authenticated
  using (public.user_is_profile_owner(user_id))
  with check (public.user_is_profile_owner(user_id));

drop policy if exists "plano_estudos_own_completed" on public.plano_estudos;
create policy "plano_estudos_own_completed"
  on public.plano_estudos for all to authenticated
  using (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  )
  with check (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  );

drop policy if exists "plano_dias_completed" on public.plano_dias;
create policy "plano_dias_completed"
  on public.plano_dias for all to authenticated
  using (
    exists (
      select 1
      from public.plano_estudos p
      where p.id = plano_dias.plano_id
        and public.user_is_profile_owner(p.user_id)
        and public.onboarding_completed(p.user_id)
    )
  )
  with check (
    exists (
      select 1
      from public.plano_estudos p
      where p.id = plano_dias.plano_id
        and public.user_is_profile_owner(p.user_id)
        and public.onboarding_completed(p.user_id)
    )
  );

drop policy if exists "plano_itens_completed" on public.plano_itens;
create policy "plano_itens_completed"
  on public.plano_itens for all to authenticated
  using (
    exists (
      select 1
      from public.plano_dias d
      join public.plano_estudos p on p.id = d.plano_id
      where d.id = plano_itens.dia_id
        and public.user_is_profile_owner(p.user_id)
        and public.onboarding_completed(p.user_id)
    )
  )
  with check (
    exists (
      select 1
      from public.plano_dias d
      join public.plano_estudos p on p.id = d.plano_id
      where d.id = plano_itens.dia_id
        and public.user_is_profile_owner(p.user_id)
        and public.onboarding_completed(p.user_id)
    )
  );

-- Progresso por aula também fica bloqueado até o novo onboarding terminar.
drop policy if exists "progress_own" on public.lesson_progress;
create policy "progress_own"
  on public.lesson_progress for all to authenticated
  using (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  )
  with check (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  );

drop policy if exists "quiz_own" on public.quiz_completions;
create policy "quiz_own"
  on public.quiz_completions for all to authenticated
  using (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  )
  with check (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  );

drop policy if exists "ccourse_own" on public.course_completions;
create policy "ccourse_own"
  on public.course_completions for all to authenticated
  using (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  )
  with check (
    public.user_is_profile_owner(user_id)
    and public.onboarding_completed(user_id)
  );

COMMIT;
