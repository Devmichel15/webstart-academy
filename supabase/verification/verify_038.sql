-- Function body must enforce caller/profile ownership.
SELECT
  strpos(
    pg_get_functiondef('public.onboarding_completed(uuid)'::regprocedure),
    'auth.uid()'
  ) > 0 AS checks_authenticated_caller,
  strpos(
    pg_get_functiondef('public.onboarding_completed(uuid)'::regprocedure),
    'user_is_profile_owner(p_profile_id)'
  ) > 0 AS checks_profile_ownership;

SELECT
  has_function_privilege(
    'authenticated',
    'public.onboarding_completed(uuid)',
    'EXECUTE'
  ) AS authenticated_can_execute,
  has_function_privilege(
    'anon',
    'public.onboarding_completed(uuid)',
    'EXECUTE'
  ) AS anon_can_execute;
