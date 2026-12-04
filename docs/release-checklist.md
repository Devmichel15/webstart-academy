# Checklist de release — WebStart

**Não executar na máquina local:** o ambiente local deste repositório usa o
mesmo Supabase da produção. Esta checklist só pode ser executada numa janela
aprovada, com a referência de produção confirmada no Dashboard. Validar
primeiro staging conforme [staging-runbook.md](./staging-runbook.md).

## 1. Antes da janela

- [ ] Confirmar que os testes, build e lint da branch `release/webstart-refactor`
      passaram e que o deploy será feito a partir do commit revisto.
- [ ] Confirmar o domínio canónico de produção no fornecedor de hosting e o
      project ref de produção no Dashboard, por duas pessoas se possível.
- [ ] Validar staging com contas de teste; nunca usar alunos reais para testar
      push ou o onboarding.
- [ ] Confirmar que `pg_cron`, `pg_net` e Vault estão ativos antes de aplicar
      migrations que usam `cron`, `net` e `vault`.
- [ ] Fazer backup antes de alterar o schema: confirmar backup/PITR recente no
      Dashboard e criar um snapshot imediatamente antes do release. Registar
      hora, responsável e procedimento de restauro. Se for necessário um dump
      offline, usar `pg_dump` nativo/cliente PostgreSQL com credenciais
      protegidas; não é necessário Docker.
- [ ] Rever `supabase migration list --linked` e guardar a lista anterior.
      Parar se o link ou o histórico não corresponderem ao projeto esperado.

## 2. Aplicar migrations na ordem segura

As migrations são cumulativas. Em qualquer destino com versões pendentes,
`supabase db push` aplica-as por ordem, sem saltar um ficheiro intermédio.

1. Verificar se 033 e 034 já estão registadas. Se não estiverem, são
   pré-requisitos da cadeia e também terão de ser aplicadas.
2. Aplicar 035 (onboarding/plano e gates RLS), depois 036 (reconciliação de
   planos existentes) e 038 (escopo próprio de `onboarding_completed`).
   035 e 038 devem ser aplicadas na mesma janela; não deixes 035 exposta sem
   038, porque 035 isolada permite consultar o estado de onboarding de outro
   perfil.
3. **Limite importante sobre 037:** se 037 estiver pendente e 038 for
   necessária, `supabase db push` não pode aplicar 038 deixando 037 para
   depois. A CLI executará 037 no caminho. Não uses `migration repair` para
   marcar 037 como aplicada sem a executar e não corras SQL manual fora do
   histórico.
4. Se 037 já estiver aplicada, não é necessário reaplicá-la. Se for aplicada
   agora por causa da ordem, mantém `VITE_ENABLE_PUSH=false` até configurar e
   testar funções/secrets. A migration 034 apenas remove o cron antigo; a 037
   agenda o job com URL dinâmica e não envia pedidos se URL/secret estiverem
   ausentes.
5. Se o requisito de negócio for não instalar nenhum objeto de 037, **bloqueia
   a aplicação de 038** até existir uma estratégia de migrations aprovada.
   Não há um `db push` seletivo seguro para este caso.

Executar primeiro o dry-run e conferir explicitamente o ref:

```powershell
$ProductionProjectRef = '<ref-produção-confirmado>'
supabase link --project-ref $ProductionProjectRef
supabase migration list --linked
supabase db push --linked --dry-run
```

Só depois da aprovação da janela e do backup:

```powershell
supabase db push --linked
supabase migration list --linked
```

Não executar `supabase db reset`, `supabase start` nem comandos contra o
ambiente local. `supabase db push` não requer Docker.

## 3. Supabase Auth e variáveis

No Dashboard > Authentication > URL Configuration:

- [ ] Definir **Site URL** para a origem canónica de produção, sem wildcard e
      sem barra final (por exemplo, `https://<domínio-produção>`).
- [ ] Adicionar a origem de produção com `/**` em **Redirect URLs**. Incluir
      apenas domínios de preview que sejam realmente usados; não permitir
      wildcards amplos.
- [ ] Confirmar que os links de login, confirmação de email e recuperação
      regressam ao domínio publicado.

No build do frontend:

- [ ] `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` apontam para produção.
- [ ] `VITE_PUBLIC_APP_URL` é o domínio canónico; `VITE_ENABLE_PUSH=false`
      enquanto as funções de push não estiverem prontas.
- [ ] Só ativar push com `VITE_ENABLE_PUSH=true` depois de 037, deploy,
      secrets/Vault, VAPID, cron e testes runtime aprovados. Nesse caso,
      configurar também `VITE_VAPID_PUBLIC_KEY`.
- [ ] Nunca definir `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY` ou
      secrets de dispatch como variáveis `VITE_*`.

## 4. Deploy e smoke test

Publica o frontend da branch aprovada. Antes de encerrar a janela, usa uma
conta nova e uma conta antiga de teste autorizada:

- [ ] **Login:** entrar, sair e voltar a entrar; confirmar redirects e ausência
      de erros de sessão.
- [ ] **Conta antiga sem onboarding:** é encaminhada ao onboarding obrigatório;
      após concluir, o progresso histórico continua presente.
- [ ] **Conta nova:** conclui onboarding, guarda preferências e recebe o plano.
- [ ] **Plano e dia atual:** verificar itens/dia corretos no fuso configurado,
      primeira data e duração estimada sem `0 min`/rótulo vazio.
- [ ] **Progresso anterior:** ao gerar plano, vídeos já concluídos em
      `lesson_progress` ou `profiles.completed_lessons` aparecem concluídos.
      O `completed_at` de `lesson_progress` é preservado; o array legado não
      contém timestamp individual, pelo que o item só legado recebe o momento
      da reconciliação.
- [ ] **Aula concluída:** concluir um vídeo e confirmar `lesson_progress`, o
      item correspondente do plano e o comportamento do foguinho. Um dia só
      conta como concluído quando todos os itens desse dia estiverem completos.
- [ ] **Cursos:** abrir cursos e módulos; confirmar que Mobile e Cibersegurança
      aparecem como “Em breve” e não como cursos disponíveis.
- [ ] **Push:** se a flag estiver ativa, executar os três cenários e confirmar
      deduplicação/logs no [runbook de staging](./staging-runbook.md). Se 037 ou
      as funções não estiverem prontas, confirmar que os controlos/convites de
      push permanecem ocultos e que login, cursos, progresso e streak funcionam.

## 5. Recuperação

1. Se falhar uma validação sem perda de dados, interromper novas alterações,
   manter/desativar `VITE_ENABLE_PUSH`, recolher logs e preferir uma correção
   **forward** (migração nova, deploy frontend corrigido) em vez de editar
   migrations já aplicadas.
2. Se o frontend falhar mas o schema estiver íntegro, republicar o artefacto
   frontend conhecido como estável. Nota: isso não contorna as políticas RLS
   de 035; a versão antiga pode continuar sem acesso a dados protegidos até
   publicar uma correção compatível.
3. Se houver corrupção ou mudança irreversível, parar escritas e seguir o
   procedimento de restauro do backup/PITR com o responsável Supabase. Avaliar
   explicitamente a perda de escritas posteriores ao backup e validar o
   restauro num ambiente isolado quando possível.
4. Depois da recuperação, confirmar migration history, onboarding/progresso,
   URL/cron e logs antes de reabrir tráfego. Não executar rollback SQL
   improvisado nem apagar linhas de migration para forçar nova aplicação.

## Estado desta checklist

O repositório foi auditado e os documentos foram preparados, mas esta
checklist **não foi executada**. Não houve ligação, backup, migration, deploy
ou teste runtime contra qualquer projeto Supabase real.
