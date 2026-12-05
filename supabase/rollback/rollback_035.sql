-- DESTRUCTIVE: removes onboarding and all study-plan data created after 035.
-- Restore the pre-035 policies on legacy progress tables before dropping the function.
BEGIN;

DROP POLICY IF EXISTS "onboarding_own" ON public.onboarding;
DROP POLICY IF EXISTS "plano_estudos_own_completed" ON public.plano_estudos;
DROP POLICY IF EXISTS "plano_dias_completed" ON public.plano_dias;
DROP POLICY IF EXISTS "plano_itens_completed" ON public.plano_itens;
DROP POLICY IF EXISTS "progress_own" ON public.lesson_progress;
DROP POLICY IF EXISTS "quiz_own" ON public.quiz_completions;
DROP POLICY IF EXISTS "ccourse_own" ON public.course_completions;

DROP FUNCTION IF EXISTS public.onboarding_completed(uuid);

CREATE POLICY "progress_own"
  ON public.lesson_progress FOR ALL TO authenticated
  USING (public.user_is_profile_owner(user_id))
  WITH CHECK (public.user_is_profile_owner(user_id));

CREATE POLICY "quiz_own"
  ON public.quiz_completions FOR ALL TO authenticated
  USING (public.user_is_profile_owner(user_id))
  WITH CHECK (public.user_is_profile_owner(user_id));

CREATE POLICY "ccourse_own"
  ON public.course_completions FOR ALL TO authenticated
  USING (public.user_is_profile_owner(user_id))
  WITH CHECK (public.user_is_profile_owner(user_id));

DROP INDEX IF EXISTS public.plano_itens_dia_idx;
DROP INDEX IF EXISTS public.plano_dias_plano_idx;
DROP INDEX IF EXISTS public.plano_estudos_user_idx;

DROP TABLE IF EXISTS public.plano_itens;
DROP TABLE IF EXISTS public.plano_dias;
DROP TABLE IF EXISTS public.plano_estudos;
DROP TABLE IF EXISTS public.onboarding;

COMMIT;
