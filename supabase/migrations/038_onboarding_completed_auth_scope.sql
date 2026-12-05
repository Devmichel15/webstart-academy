-- The onboarding gate may only reveal the caller's own completion status.

BEGIN;

create or replace function public.onboarding_completed(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.onboarding onboarding
    where auth.uid() is not null
      and public.user_is_profile_owner(p_profile_id)
      and onboarding.user_id = p_profile_id
      and onboarding.status = 'completed'
  );
$$;

revoke all on function public.onboarding_completed(uuid) from public, anon;
grant execute on function public.onboarding_completed(uuid) to authenticated;

COMMIT;
