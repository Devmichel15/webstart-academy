BEGIN;

ALTER TABLE public.onboarding
  ADD COLUMN IF NOT EXISTS curso_escolhido text;

ALTER TABLE public.onboarding
  DROP CONSTRAINT IF EXISTS onboarding_passo_atual_check;

ALTER TABLE public.onboarding
  ADD CONSTRAINT onboarding_passo_atual_check
  CHECK (passo_atual BETWEEN 1 AND 9);

COMMIT;
