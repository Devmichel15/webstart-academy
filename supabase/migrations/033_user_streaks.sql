create table if not exists public.user_streaks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  last_activity_on date,
  timezone text not null default 'Africa/Luanda',
  freezes_available integer not null default 0 check (freezes_available >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.streak_notification_deliveries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null check (notification_type in ('reminder', 'risk', 'last_call', 'broken', 'milestone')),
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, notification_type, day)
);

create index if not exists user_streaks_active_idx
  on public.user_streaks (current_streak, last_activity_on)
  where current_streak > 0;

alter table public.user_streaks enable row level security;
alter table public.streak_notification_deliveries enable row level security;

drop policy if exists "user_streaks_own" on public.user_streaks;
create policy "user_streaks_own"
  on public.user_streaks for select to authenticated
  using (public.user_is_profile_owner(user_id));

revoke all on public.user_streaks from anon, authenticated;
grant select on public.user_streaks to authenticated;
grant all on public.user_streaks to service_role;

revoke all on public.streak_notification_deliveries from anon, authenticated;
grant all on public.streak_notification_deliveries to service_role;

create or replace function public.register_study_activity(
  p_user_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.user_streaks%rowtype;
  v_today date;
  v_yesterday date;
  v_current integer;
  v_longest integer;
  v_bonus integer := 0;
  v_penalty integer := 0;
  v_changed boolean := false;
  v_broke boolean := false;
  v_milestone boolean := false;
  v_xp integer;
  v_level integer;
begin
  insert into public.user_streaks (user_id, current_streak, longest_streak, last_activity_on, timezone)
  select p.id, coalesce(p.streak, 0), coalesce(p.streak, 0), p.last_study_date, 'Africa/Luanda'
  from public.profiles p
  where p.id = p_user_id
  on conflict (user_id) do nothing;

  select * into v_row
  from public.user_streaks
  where user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('error', 'profile_not_found');
  end if;

  v_today := (p_now at time zone v_row.timezone)::date;
  v_yesterday := v_today - 1;

  if v_row.last_activity_on is distinct from v_today then
    v_changed := true;

    if v_row.last_activity_on = v_yesterday then
      v_current := v_row.current_streak + 1;
      v_bonus := case when v_current >= 7 then 50 when v_current >= 3 then 20 else 10 end;
    else
      v_broke := v_row.last_activity_on is not null;
      v_current := 1;
      if v_broke then
        v_penalty := case
          when v_row.current_streak >= 7 then 25
          when v_row.current_streak >= 3 then 10
          else 0
        end;
      end if;
    end if;

    v_longest := greatest(v_row.longest_streak, v_current);
    v_milestone := v_current in (3, 7, 14, 30, 60, 100);

    update public.user_streaks
    set current_streak = v_current,
        longest_streak = v_longest,
        last_activity_on = v_today,
        updated_at = now()
    where user_id = p_user_id;

    select greatest(0, coalesce(xp, 0) - v_penalty) + v_bonus
    into v_xp
    from public.profiles
    where id = p_user_id;

    v_level := case
      when v_xp >= 5000 then 10
      when v_xp >= 3000 then 9
      when v_xp >= 2000 then 8
      when v_xp >= 1500 then 7
      when v_xp >= 1000 then 6
      when v_xp >= 700 then 5
      when v_xp >= 400 then 4
      when v_xp >= 200 then 3
      when v_xp >= 50 then 2
      else 1
    end;

    update public.profiles
    set streak = v_current,
        last_study_date = v_today,
        xp = v_xp,
        level = v_level
    where id = p_user_id;
  else
    v_current := v_row.current_streak;
    v_longest := v_row.longest_streak;
  end if;

  return jsonb_build_object(
    'current_streak', v_current,
    'longest_streak', v_longest,
    'last_activity_on', v_today,
    'changed', v_changed,
    'broke', v_broke,
    'bonus_xp', v_bonus,
    'penalty_xp', v_penalty,
    'milestone', v_milestone,
    'xp', v_xp
  );
end;
$$;

revoke all on function public.register_study_activity(uuid, timestamptz) from public;
grant execute on function public.register_study_activity(uuid, timestamptz) to authenticated;
grant execute on function public.register_study_activity(uuid, timestamptz) to service_role;
