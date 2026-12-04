-- Stage 4: preference, idempotency, timezone-aware study reminders, and events.

alter table public.push_preferences
  add column if not exists exercise_activity_enabled boolean not null default true;

alter table public.onboarding
  add column if not exists timezone text not null default 'Africa/Luanda';

alter table public.user_streaks
  add column if not exists last_study_started_at timestamptz;

alter table public.plano_itens
  add column if not exists aula_titulo text,
  add column if not exists curso text;

update public.user_streaks streak
set timezone = onboarding.timezone
from public.onboarding onboarding
where onboarding.user_id = streak.user_id;

create or replace function public.apply_onboarding_study_timezone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
begin
  select onboarding.timezone into v_timezone
    from public.onboarding onboarding
   where onboarding.user_id = new.user_id;
  if v_timezone is not null then
    new.timezone := v_timezone;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_user_streak_onboarding_timezone on public.user_streaks;
create trigger trg_user_streak_onboarding_timezone
  before insert on public.user_streaks
  for each row execute function public.apply_onboarding_study_timezone();

create or replace function public.sync_onboarding_study_timezone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.user_streaks
     set timezone = new.timezone
   where user_id = new.user_id
     and timezone is distinct from new.timezone;
  return new;
end;
$$;

drop trigger if exists trg_onboarding_study_timezone on public.onboarding;
create trigger trg_onboarding_study_timezone
  after insert or update on public.onboarding
  for each row execute function public.sync_onboarding_study_timezone();

create table if not exists public.notificacoes_enviadas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null check (
    tipo in ('exercise_activity', 'streak_near_loss', 'streak_lost')
  ),
  variante text not null,
  enviado_em timestamptz not null default now(),
  dedupe_key text not null,
  constraint notificacoes_enviadas_idempotency_key
    unique (user_id, tipo, dedupe_key)
);

create index if not exists notificacoes_enviadas_recent_idx
  on public.notificacoes_enviadas (user_id, tipo, enviado_em desc);

alter table public.notificacoes_enviadas enable row level security;
revoke all on public.notificacoes_enviadas from anon, authenticated;
grant all on public.notificacoes_enviadas to service_role;

create or replace function public.claim_notification_delivery(
  p_user_id uuid,
  p_tipo text,
  p_variante text,
  p_dedupe_key text,
  p_window_key text default null,
  p_daily_limit integer default null,
  p_window_start timestamptz default null,
  p_window_end timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_previous_variant text;
begin
  if p_user_id is null
     or p_tipo is null
     or p_tipo not in ('exercise_activity', 'streak_near_loss', 'streak_lost')
     or nullif(trim(p_variante), '') is null
     or nullif(trim(p_dedupe_key), '') is null then
    raise exception 'Invalid notification delivery claim.'
      using errcode = '22023';
  end if;

  if p_tipo = 'exercise_activity' then
    if p_daily_limit is null
       or p_daily_limit not between 1 and 2
       or nullif(trim(p_window_key), '') is null
       or p_window_start is null
       or p_window_end is null
       or p_window_start >= p_window_end then
      raise exception 'Invalid exercise notification rate limit.'
        using errcode = '22023';
    end if;
  elsif p_daily_limit is not null then
    raise exception 'Daily limits are only supported for exercise notifications.'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_user_id::text || ':' || p_tipo || ':' ||
        coalesce(p_window_key, p_dedupe_key),
      0
    )
  );

  if exists (
    select 1
      from public.notificacoes_enviadas sent
     where sent.user_id = p_user_id
       and sent.tipo = p_tipo
       and sent.dedupe_key = p_dedupe_key
  ) then
    return false;
  end if;

  select sent.variante into v_previous_variant
    from public.notificacoes_enviadas sent
   where sent.user_id = p_user_id
     and sent.tipo = p_tipo
   order by sent.enviado_em desc
   limit 1;
  if v_previous_variant = p_variante then
    return false;
  end if;

  if p_tipo = 'exercise_activity' then
    select count(*) into v_count
      from public.notificacoes_enviadas sent
     where sent.user_id = p_user_id
       and sent.tipo = p_tipo
       and sent.enviado_em >= p_window_start
       and sent.enviado_em < p_window_end;

    if v_count >= p_daily_limit then
      return false;
    end if;
  end if;

  insert into public.notificacoes_enviadas
    (user_id, tipo, variante, enviado_em, dedupe_key)
  values
    (p_user_id, p_tipo, p_variante, now(), p_dedupe_key);
  return true;
end;
$$;

revoke all on function public.claim_notification_delivery(
  uuid, text, text, text, text, integer, timestamptz, timestamptz
) from public, anon, authenticated;
grant execute on function public.claim_notification_delivery(
  uuid, text, text, text, text, integer, timestamptz, timestamptz
) to service_role;

create or replace function public.get_latest_notification_history(
  p_user_ids uuid[],
  p_types text[]
)
returns table (
  user_id uuid,
  tipo text,
  variante text,
  sent_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (sent.user_id, sent.tipo)
    sent.user_id, sent.tipo, sent.variante, sent.enviado_em as sent_at
  from public.notificacoes_enviadas sent
  where sent.user_id = any(p_user_ids)
    and sent.tipo = any(p_types)
  order by sent.user_id, sent.tipo, sent.enviado_em desc;
$$;

revoke all on function public.get_latest_notification_history(uuid[], text[])
  from public, anon, authenticated;
grant execute on function public.get_latest_notification_history(uuid[], text[])
  to service_role;

create or replace function public.register_study_started(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null or not public.user_is_profile_owner(p_user_id) then
    raise exception 'Not allowed to record study activity.'
      using errcode = '42501';
  end if;

  if not public.onboarding_completed(p_user_id) then
    raise exception 'Onboarding is required.'
      using errcode = '42501';
  end if;

  insert into public.user_streaks (user_id, last_study_started_at)
  values (p_user_id, now())
  on conflict (user_id) do update
    set last_study_started_at = greatest(
      coalesce(public.user_streaks.last_study_started_at, '-infinity'::timestamptz),
      excluded.last_study_started_at
    ),
    updated_at = now();
end;
$$;

revoke all on function public.register_study_started(uuid) from public, anon;
grant execute on function public.register_study_started(uuid) to authenticated;
grant execute on function public.register_study_started(uuid) to service_role;

alter table public.push_events
  drop constraint if exists push_events_type_check;
alter table public.push_events
  add constraint push_events_type_check
  check (type in (
    'new_post',
    'lesson_completed',
    'project_liked',
    'project_commented',
    'exercise_completed'
  ));

create or replace function public.enqueue_exercise_completed(
  p_exercise text,
  p_lesson_title text default null,
  p_course text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile uuid := public.current_auth_profile_id();
  v_event_id uuid;
begin
  if v_profile is null or not public.onboarding_completed(v_profile) then
    raise exception 'Completed onboarding is required.'
      using errcode = '42501';
  end if;
  if nullif(trim(p_exercise), '') is null or char_length(p_exercise) > 120
     or char_length(coalesce(p_lesson_title, '')) > 180
     or char_length(coalesce(p_course, '')) > 120 then
    raise exception 'Invalid exercise event details.'
      using errcode = '22023';
  end if;

  insert into public.push_events (type, actor_profile_id, payload)
  values (
    'exercise_completed',
    v_profile,
    jsonb_build_object(
      'exercise', trim(p_exercise),
      'lessonTitle', nullif(trim(p_lesson_title), ''),
      'course', nullif(trim(p_course), '')
    )
  )
  returning id into v_event_id;

  perform public.dispatch_push_event(v_event_id);
  return v_event_id;
end;
$$;

revoke all on function public.enqueue_exercise_completed(text, text, text)
  from public, anon;
grant execute on function public.enqueue_exercise_completed(text, text, text)
  to authenticated;

-- Push delivery is routed through the current project setting; there is no
-- fallback URL that could send a development event to another Supabase project.
create or replace function public.dispatch_push_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base_url text := nullif(
    rtrim(current_setting('app.settings.supabase_functions_url', true), '/'),
    ''
  );
  v_secret text;
begin
  if v_base_url is null then
    raise warning 'app.settings.supabase_functions_url is not configured; event % remains queued.', p_event_id;
    return;
  end if;

  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'push_dispatch_secret'
   limit 1;
  if v_secret is null then
    raise warning 'push_dispatch_secret is not configured; event % remains queued.', p_event_id;
    return;
  end if;

  perform net.http_post(
    url := v_base_url || '/functions/v1/push-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-dispatch-secret', v_secret
    ),
    body := jsonb_build_object('event_id', p_event_id)
  );
end;
$$;

create or replace function public.get_push_preferences()
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_profile uuid := public.current_auth_profile_id();
  v_row public.push_preferences%rowtype;
begin
  if v_profile is null then
    raise exception 'Sessão inválida.' using errcode = '42501';
  end if;

  select * into v_row
    from public.push_preferences
   where user_id = v_profile;

  return jsonb_build_object(
    'push_enabled', coalesce(v_row.push_enabled, false),
    'learning_enabled', coalesce(v_row.learning_enabled, true),
    'streak_enabled', coalesce(v_row.streak_enabled, true),
    'community_enabled', coalesce(v_row.community_enabled, true),
    'comments_enabled', coalesce(v_row.comments_enabled, true),
    'reminders_enabled', coalesce(v_row.reminders_enabled, false),
    'study_activity_enabled', coalesce(v_row.study_activity_enabled, true),
    'exercise_activity_enabled', coalesce(v_row.exercise_activity_enabled, true),
    'reminder_hour', coalesce(v_row.reminder_hour, 19),
    'reminder_days', coalesce(v_row.reminder_days, '{1,2,3,4,5}'::smallint[]),
    'last_test_sent_at', v_row.last_test_sent_at
  );
end;
$$;

create or replace function public.upsert_push_preferences(p_patch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_profile uuid := public.current_auth_profile_id();
  v_set text := '';
  v_days smallint[] := '{}'::smallint[];
  v_key text;
begin
  if v_profile is null then
    raise exception 'Sessão inválida.' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'Dados inválidos.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_patch) as key
     where key not in (
       'push_enabled', 'learning_enabled', 'streak_enabled',
       'community_enabled', 'comments_enabled', 'reminders_enabled',
       'study_activity_enabled', 'exercise_activity_enabled',
       'reminder_hour', 'reminder_days'
     )
  ) then
    raise exception 'Campo não editável pelo utilizador.' using errcode = '42501';
  end if;

  insert into public.push_preferences (user_id)
  values (v_profile)
  on conflict (user_id) do nothing;

  foreach v_key in array array[
    'push_enabled', 'learning_enabled', 'streak_enabled',
    'community_enabled', 'comments_enabled', 'reminders_enabled',
    'study_activity_enabled', 'exercise_activity_enabled'
  ] loop
    continue when not (p_patch ? v_key);
    if jsonb_typeof(p_patch -> v_key) is distinct from 'boolean' then
      raise exception 'Valor inválido para %.', v_key using errcode = '22023';
    end if;
    v_set := v_set || case when v_set <> '' then ', ' else '' end
      || format('%I = %L::boolean', v_key, p_patch ->> v_key);
  end loop;

  if p_patch ? 'reminder_hour' then
    if jsonb_typeof(p_patch -> 'reminder_hour') is distinct from 'number'
       or (p_patch ->> 'reminder_hour')::int not between 0 and 23 then
      raise exception 'A hora do lembrete tem de estar entre 0 e 23.'
        using errcode = '22023';
    end if;
    v_set := v_set || case when v_set <> '' then ', ' else '' end
      || format('reminder_hour = %s', (p_patch ->> 'reminder_hour')::int);
  end if;

  if v_set <> '' then
    execute 'update public.push_preferences set ' || v_set || ' where user_id = $1'
      using v_profile;
  end if;

  if p_patch ? 'reminder_days' then
    if jsonb_typeof(p_patch -> 'reminder_days') is distinct from 'array'
       or exists (
         select 1 from jsonb_array_elements_text(p_patch -> 'reminder_days') item
          where item.value !~ '^[0-6]$'
       ) then
      raise exception 'Valor inválido para os dias do lembrete.'
        using errcode = '22023';
    end if;
    v_days := array(
      select jsonb_array_elements_text(p_patch -> 'reminder_days')::smallint
    );
    update public.push_preferences
       set reminder_days = v_days
     where user_id = v_profile;
  end if;

  return public.get_push_preferences();
end;
$$;

-- Replace the historical scheduled URL fallback with the current project URL.
select cron.unschedule(jobid)
  from cron.job
 where jobname = 'foguinho-streak-job';

select cron.schedule(
  'foguinho-streak-job',
  '*/15 * * * *',
  $job$
  do $$
  declare
    v_base_url text := nullif(
      rtrim(current_setting('app.settings.supabase_functions_url', true), '/'),
      ''
    );
    v_secret text;
  begin
    select decrypted_secret into v_secret
      from vault.decrypted_secrets
     where name = 'streak_job_secret'
     limit 1;
    if v_base_url is null or v_secret is null then
      raise warning 'Streak job skipped: configure app.settings.supabase_functions_url and streak_job_secret.';
      return;
    end if;
    perform net.http_post(
      url := v_base_url || '/functions/v1/streak-job',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-streak-job-secret', v_secret
      ),
      body := jsonb_build_object('triggered_by', 'pg_cron')
    );
  end;
  $$;
  $job$
);
