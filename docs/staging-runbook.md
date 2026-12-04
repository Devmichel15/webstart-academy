# Runbook de staging — WebStart

Este procedimento é apenas para um projeto Supabase de **staging descartável**.
Não o executes com a referência do projeto de produção. O ambiente local deste
repositório partilha atualmente o Supabase de produção; não uses a aplicação
local para validar estes passos.

## Pré-requisitos

- Supabase CLI 2.114.0 ou compatível, Node/npm e acesso ao projeto staging.
- Não é necessário Docker: `supabase db push` aplica migrations remotas e
  `functions deploy --use-api` faz o bundle no serviço da Supabase.
- Antes da primeira migration, confirma no Dashboard que `pg_cron`, `pg_net`
  e Vault estão disponíveis/ativados. A cadeia anterior também usa `net` e
  `vault`; 034 consulta `cron.job` e 037 agenda o job. Se alguma extensão
  estiver desligada, ativa-a em staging antes de `db push`.
- Confirma a referência do projeto no Dashboard antes de cada operação. Usa
  uma conta de teste e nunca dados de alunos reais.
- O repositório inclui `supabase/config.toml`; não executes `supabase init
  --force`, porque isso pode substituir a configuração.

## Ligar e aplicar migrations

Abre PowerShell na raiz do repositório e define a referência obtida no
Dashboard de staging:

```powershell
$StagingProjectRef = '<ref-do-projeto-staging>'
supabase link --project-ref $StagingProjectRef
```

Se a CLI pedir a password da base de dados, introdu-la no prompt; não a
acrescentes ao comando nem a guardes no repositório. Confirma o destino e o
histórico remoto antes de avançar:

```powershell
supabase migration list --linked
supabase db push --linked --dry-run
```

Revê a lista apresentada. `db push` aplica **todas** as migrations em falta,
pela ordem numérica; não existe um modo seguro de pedir apenas 035, 036 e 038
saltando 037. Se o destino/histórico não for o esperado, pára e corrige o
link. Só depois de confirmar que é staging:

```powershell
supabase db push --linked
supabase migration list --linked
```

Uma aplicação limpa percorre 001–038. O 034 apenas remove o cron antigo; o 037
cria o cron com URL dinâmica. Se 037 ainda estiver pendente quando for preciso
aplicar 038, a CLI também aplicará 037. Mantém o frontend com
`VITE_ENABLE_PUSH=false` até terminar a configuração e os testes de push.

## Segredos, URL e cron

Cria valores aleatórios distintos para staging. Guarda-os num gestor de
segredos; não os coloques em ficheiros versionados nem no histórico da shell.
Define como secrets das Edge Functions:

| Secret | Necessário para | Correspondência |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY` | Envio Web Push | Igual à chave pública do frontend |
| `VAPID_PRIVATE_KEY` | Envio Web Push | Privada; apenas na Edge Function |
| `VAPID_SUBJECT` | Envio Web Push | `mailto:` ou URL de contacto |
| `PUSH_DISPATCH_SECRET` | `push-dispatch` | Igual ao Vault `push_dispatch_secret` |
| `STREAK_JOB_SECRET` | `streak-job` | Igual ao Vault `streak_job_secret` |

`SUPABASE_URL` e `SUPABASE_ANON_KEY` são fornecidos pelo runtime. A função
também precisa de `SUPABASE_SERVICE_ROLE_KEY`; usa o valor fornecido pelo
projeto e nunca o exponhas ao frontend. `EXERCISE_PUSH_DAILY_LIMIT` é opcional
(1 ou 2; default 1), tal como `PUSH_ENDPOINT_ALLOWLIST`. Os ajustes opcionais
do `streak-job` são `STREAK_DEFAULT_STUDY_TIME` (19:00), 
`STREAK_NEAR_LOSS_DELAY_MINUTES` (60), `STREAK_LOST_DAILY_DAYS` (4),
`STREAK_LOST_WEEKLY_INTERVAL_DAYS` (7) e `STREAK_LOST_MAX_DAYS` (28).

Usa um ficheiro fora do repositório, com permissões locais restritas:

```powershell
$SecretsFile = '<caminho-seguro-fora-do-repositório>'
supabase secrets set --project-ref $StagingProjectRef --env-file $SecretsFile
```

Remove o ficheiro seguro depois do deploy. Não executes comandos contendo
valores reais numa consola partilhada.

Configura apenas em staging:

1. Define `app.settings.supabase_functions_url` com a URL base deste projeto
   (por exemplo, `https://<ref>.supabase.co`, sem `/functions/v1`) através da
   configuração PostgreSQL do projeto.
2. No Vault, cria `push_dispatch_secret` e `streak_job_secret` com os valores
   que correspondem aos secrets das funções.
3. Depois das migrations, confirma o cron:

```sql
select jobname, schedule, active
from cron.job
where jobname = 'foguinho-streak-job';
```

O resultado esperado é um job ativo `foguinho-streak-job` com `*/15 * * * *`.
O job não faz chamadas se a URL base ou o secret de Vault estiverem ausentes.
As migrations 024/037 criam os triggers e funções de dispatch; não cries
triggers manualmente. 037 encaminha eventos para `push-dispatch` e agenda
`streak-job`; 034 já não contém um destino fixo.

## Deploy das Edge Functions

`push-dispatch` e `streak-job` são chamados por Postgres com headers secretos,
sem JWT de utilizador. Desativa a verificação JWT da gateway apenas para estas
duas funções; os handlers continuam a validar os secrets. As funções chamadas
pelo frontend mantêm a validação JWT:

```powershell
supabase functions deploy push-dispatch --project-ref $StagingProjectRef --use-api --no-verify-jwt
supabase functions deploy streak-job --project-ref $StagingProjectRef --use-api --no-verify-jwt
supabase functions deploy push-subscribe --project-ref $StagingProjectRef --use-api
supabase functions deploy push-send --project-ref $StagingProjectRef --use-api
```

`legacy-read` só é necessário se o projeto staging ainda usar a leitura
histórica do Firebase. Mantém a verificação JWT ativa; a própria função também
valida o token. Se for usada, configura `FIREBASE_SERVICE_ACCOUNT` apenas como
secret e confirma que a conta de serviço tem acesso de leitura ao Firestore.

```powershell
supabase functions deploy legacy-read --project-ref $StagingProjectRef --use-api
```

No build de staging define `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e
`VITE_PUBLIC_APP_URL`. Mantém `VITE_ENABLE_PUSH=false` até os testes abaixo
passarem; depois define `VITE_VAPID_PUBLIC_KEY` e `VITE_ENABLE_PUSH=true` num
deploy separado. Nunca coloques a chave VAPID privada ou a service role key no
frontend.

## Contas de teste e runtime

Prepara em staging:

- Uma conta antiga com progresso de vídeo e sem linha de onboarding.
- Uma conta nova sem progresso.
- Uma conta destinatária com onboarding concluído, plano ativo, push ativado,
  preferência `exercise_activity_enabled=true` e subscrição Web Push válida.
- Uma segunda conta para ser o ator do exercício. O ator não deve receber o
  próprio push.

Permite notificações no browser de staging. Para os cenários de streak,
configura a conta de teste em `Africa/Luanda`, ativa push/streak e mantém um
plano ativo. Para invocar manualmente o job sem expor o secret, usa uma
variável segura da sessão PowerShell:

```powershell
$Headers = @{
  'x-streak-job-secret' = $env:STREAK_JOB_SECRET
  'Content-Type' = 'application/json'
}
Invoke-RestMethod -Method Post `
  -Uri "https://$StagingProjectRef.supabase.co/functions/v1/streak-job" `
  -Headers $Headers -Body '{"triggered_by":"manual-staging-test"}'
```

| Push | Preparação/ação | Resultado esperado |
| --- | --- | --- |
| Exercício concluído | Com 037 aplicado e push ativo, o ator conclui um exercício na aplicação. O destinatário opt-in não estudou nesse dia local e tem uma subscrição válida. | Um evento `exercise_completed` é processado; o destinatário recebe inbox/push, o ator não recebe o próprio evento e a repetição não duplica o envio. |
| Quase a perder o foguinho | Para a conta de teste, define `last_activity_on` como ontem, mantém streak > 0 e plano ativo, e deixa passar `hora_estudo + 60 min` no fuso local. Invoca `streak-job`. | Uma notificação `streak_near_loss` chega uma vez nesse dia; uma segunda execução não duplica. Uma atividade/conclusão no dia atual impede o aviso. |
| Retoma / streak perdido | Define `last_activity_on` há pelo menos 3 dias, com última notificação há mais de 24 h (ou nenhuma), onboarding/plano ativos e push ligado. Invoca o job. Repete após menos de 24 h e, num teste separado, regista estudo hoje. | A primeira execução envia `streak_lost`; uma execução antes de 24 h não envia outra. Ao retomar o estudo, não há novo aviso. O código envia diariamente nos primeiros 4 dias de inatividade e depois semanalmente, não a cada 24 h indefinidamente. |

Confirma também nos logs das funções, Postgres e cron: sem `401`/`500`, sem
eventos presos, sem destinatários duplicados, e sem URL de produção. Limpa as
linhas/testes criados em staging depois da validação.

## Limites desta validação

Este runbook descreve como validar staging; não prova que as migrations foram
executadas num projeto. O repositório não foi aplicado nem ligado a qualquer
Supabase durante esta auditoria. Uma aplicação local completa 001–038 e a
execução das Edge Functions num runtime Deno continuam por validar.
