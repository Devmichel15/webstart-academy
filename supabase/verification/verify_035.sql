-- Tables and RLS state created by 035.
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('onboarding', 'plano_estudos', 'plano_dias', 'plano_itens')
ORDER BY c.relname;

-- Phase-one onboarding timezone column.
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'onboarding'
  AND column_name = 'timezone';

-- New-plan and legacy-progress policies.
SELECT tablename, policyname, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'onboarding', 'plano_estudos', 'plano_dias', 'plano_itens',
    'lesson_progress', 'quiz_completions', 'course_completions'
  )
ORDER BY tablename, policyname;

SELECT pg_get_functiondef('public.onboarding_completed(uuid)'::regprocedure);
