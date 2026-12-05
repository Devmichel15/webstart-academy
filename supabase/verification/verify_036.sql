-- Columns added by 036 and moved into phase one from 037.
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'plano_itens'
  AND column_name IN ('aula_titulo', 'curso', 'descricao', 'review_required')
ORDER BY column_name;

-- Should be zero after the legacy progress backfill.
SELECT count(*) AS planned_completed_videos_not_reconciled
FROM public.plano_itens item
JOIN public.plano_dias day ON day.id = item.dia_id
JOIN public.plano_estudos plan ON plan.id = day.plano_id
JOIN public.profiles profile ON profile.id = plan.user_id
WHERE item.tipo = 'video'
  AND item.status <> 'completed'
  AND (
    EXISTS (
      SELECT 1
      FROM public.lesson_progress progress
      WHERE progress.user_id = plan.user_id
        AND progress.lesson_id = item.aula_id
        AND progress.completed = true
    )
    OR profile.completed_lessons @> jsonb_build_array(item.aula_id)
  );
