-- Metadados do mini-desafio e reconciliação do progresso legado por aula.

BEGIN;

alter table public.plano_itens
  add column if not exists aula_titulo text,
  add column if not exists curso text,
  add column if not exists descricao text,
  add column if not exists review_required boolean not null default false;

-- lesson_progress já é a fonte de progresso por aula dos cursos/trilhas.
-- Espelha as conclusões históricas apenas nos itens de vídeo planeados.
update public.plano_itens item
set status = 'completed',
    concluido_em = coalesce(item.concluido_em, progress.completed_at, now())
from public.plano_dias day
join public.plano_estudos plan on plan.id = day.plano_id
join public.lesson_progress progress
  on progress.user_id = plan.user_id
 and progress.completed = true
where item.dia_id = day.id
  and item.tipo = 'video'
  and item.aula_id = progress.lesson_id
  and item.status <> 'completed';

-- Também cobre perfis legados cujo completed_lessons ainda não foi normalizado
-- em lesson_progress. Não altera nem remove o dado legado original.
update public.plano_itens item
set status = 'completed',
    concluido_em = coalesce(item.concluido_em, now())
from public.plano_dias day
join public.plano_estudos plan on plan.id = day.plano_id
join public.profiles profile on profile.id = plan.user_id
where item.dia_id = day.id
  and item.tipo = 'video'
  and profile.completed_lessons @> jsonb_build_array(item.aula_id)
  and item.status <> 'completed';

COMMIT;
