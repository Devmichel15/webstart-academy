-- Removes columns added by 036 (and the plan metadata columns shared with 037).
-- Backfilled status/completion timestamps are retained because they represent
-- completions already present in legacy sources. Exact pre-migration state
-- requires restoring the full database backup.
BEGIN;

ALTER TABLE public.plano_itens
  DROP COLUMN IF EXISTS review_required,
  DROP COLUMN IF EXISTS descricao,
  DROP COLUMN IF EXISTS curso,
  DROP COLUMN IF EXISTS aula_titulo;

COMMIT;
