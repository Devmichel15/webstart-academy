-- SECURITY WARNING: this restores the 035 implementation, which allows an
-- authenticated caller to probe another profile's onboarding-completion bit.
-- Prefer a forward fix; run only after an explicit security-risk decision.
BEGIN;

CREATE OR REPLACE FUNCTION public.onboarding_completed(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.onboarding o
    WHERE o.user_id = p_profile_id
      AND o.status = 'completed'
  );
$$;

REVOKE ALL ON FUNCTION public.onboarding_completed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.onboarding_completed(uuid) TO authenticated;

COMMIT;
