# Release da Fase 1 — WebStart

Escopo: aplicar apenas 035, 036 e 038, nesta ordem, e publicar o frontend com
push desativado. A migração 037, as Edge Functions, os secrets e o cron ficam
para a Fase 2. Não executar estes passos sem backup verificado e confirmação
explícita do destino de produção.

## a) Backup lógico da base de dados

O dump deve ficar num disco local protegido, fora do Supabase. Instalar os
PostgreSQL Command Line Tools para Windows e confirmar que `pg_dump.exe` e
`pg_restore.exe` estão no `PATH`. Estes comandos ainda não estão instalados
neste ambiente. Download oficial:
[PostgreSQL para Windows](https://www.postgresql.org/download/windows/).

No PowerShell, copiar host, porta e utilizador do painel Supabase > **Connect**
(usar a ligação direta ou Session Pooler conforme a rede). A password é pedida
interativamente e não deve ser colocada no comando, num `.env` ou no Git.

```powershell
$ErrorActionPreference = 'Stop'
$DbHost = Read-Host 'Host PostgreSQL copiado de Supabase > Connect'
$DbPort = Read-Host 'Porta PostgreSQL copiada de Supabase > Connect'
$DbUser = Read-Host 'Utilizador PostgreSQL copiado de Supabase > Connect'
$BackupDir = Join-Path $env:USERPROFILE 'Documents\WebStartBackups'
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$Identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls.exe $BackupDir /inheritance:r /grant:r "${Identity}:(OI)(CI)F"
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível restringir as permissões do diretório de backup.' }

$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackupFile = Join-Path $BackupDir "webstart-prod-$Stamp.dump"
$PgDump = (Get-Command pg_dump.exe -ErrorAction Stop).Source
$PgRestore = (Get-Command pg_restore.exe -ErrorAction Stop).Source

& $PgDump --host $DbHost --port $DbPort --username $DbUser --dbname postgres `
  --format=custom --file $BackupFile --password
if ($LASTEXITCODE -ne 0) { throw 'pg_dump falhou; não aplicar migrações.' }

& $PgRestore --list $BackupFile | Out-File "$BackupFile.list" -Encoding utf8
if ($LASTEXITCODE -ne 0) { throw 'O arquivo não passou na leitura de índice do pg_restore.' }
Get-FileHash $BackupFile -Algorithm SHA256
Get-Item $BackupFile | Select-Object FullName, Length, LastWriteTime
```

Guardar o `.dump` e o SHA-256 numa localização encriptada fora do computador
(por exemplo, disco externo com BitLocker). `pg_restore --list` verifica se o
arquivo pode ser lido, mas não substitui um ensaio de restauro. Um dump lógico
não inclui objetos binários do Supabase Storage, configurações de Auth, secrets
de Edge Functions ou configurações do projeto.

**Restauro:** fazer primeiro num projeto PostgreSQL/Supabase isolado. O comando
`--clean` abaixo remove objetos existentes no destino. Não o apontar à
produção sem autorização explícita, janela de manutenção e aceitação da perda
de todas as escritas posteriores ao backup.

```powershell
$RestoreHost = Read-Host 'Host do destino isolado de restauro'
$RestorePort = Read-Host 'Porta do destino'
$RestoreUser = Read-Host 'Utilizador do destino'
$PgRestore = (Get-Command pg_restore.exe -ErrorAction Stop).Source
& $PgRestore --host $RestoreHost --port $RestorePort --username $RestoreUser `
  --dbname postgres --clean --if-exists --exit-on-error --single-transaction `
  --password $BackupFile
if ($LASTEXITCODE -ne 0) { throw 'Restauro falhou; não usar o destino como recuperação.' }
```

Este restauro lógico não substitui o mecanismo de backup/PITR do Supabase. Um
restauro do backup gerido pela Supabase substitui o estado atual do projeto e
causa indisponibilidade; confirmar o ponto de recuperação no Dashboard antes
de o aprovar.

## b) Confirmar o histórico remoto

Definir o projeto explicitamente e consultar o histórico **antes** de executar
qualquer SQL:

```sql
SELECT version, name
FROM supabase_migrations.schema_migrations
WHERE version IN ('035', '036', '037', '038')
ORDER BY version;
```

Com 001–034 aplicadas, o resultado esperado agora é **zero linhas**. Se alguma
versão 035–038 aparecer, parar e reconciliar o estado com o histórico real; não
reexecutar uma migração por suposição.

Alternativa de leitura pelo CLI:

```powershell
$ProductionProjectRef = Read-Host 'Confirma o project ref de produção'
supabase migration list --project-ref $ProductionProjectRef
```

O Git não confirma o estado remoto; esta query deve ser executada pelo
responsável no projeto de produção. **Nunca usar `supabase db push` para a
Fase 1.** A 037 é push (Fase 2) e a 039 do ranking está pendente de decisão;
`db push` aplicaria todas as migrações locais ainda pendentes, podendo aplicar
ambas além de qualquer outra versão. Aplicar manualmente apenas 035, 036 e 038.

## c) Aplicar 035 → 036 → 038

As três migrações contêm `BEGIN;`/`COMMIT;` e usam operações transacionais do
PostgreSQL. Não contêm `CREATE INDEX CONCURRENTLY` nem outra operação que exija
sair da transação. Se uma instrução falhar, `psql` com `ON_ERROR_STOP` interrompe
o ficheiro e o bloco transacional é revertido.
Nenhuma das três cria triggers; por isso não há triggers para remover nos
scripts de rollback.

Como a 037 tem de ficar pendente, aplicar **um ficheiro de cada vez** com
`psql`, depois registar essa versão no histórico com `supabase migration repair`.
O comando `repair` só atualiza o histórico; não executa o SQL. Nunca o executar
se o `psql` da migração correspondente falhou.

Preparação comum no PowerShell (usar os dados de ligação do painel **Connect**,
não partilhar a password):

```powershell
$ErrorActionPreference = 'Stop'
$ProductionProjectRef = Read-Host 'Project ref de produção'
$DbHost = Read-Host 'Host PostgreSQL de Connect'
$DbPort = Read-Host 'Porta de Connect'
$DbUser = Read-Host 'Utilizador de Connect'
$Psql = (Get-Command psql.exe -ErrorAction Stop).Source
$PsqlArgs = @('--host', $DbHost, '--port', $DbPort, '--username', $DbUser,
  '--dbname', 'postgres', '--password', '--set', 'ON_ERROR_STOP=1')
```

Executar cada passo apenas depois de confirmar novamente o project ref:

**035**

```powershell
& $Psql @PsqlArgs --file .\supabase\migrations\035_onboarding_study_plan.sql
if ($LASTEXITCODE -ne 0) { throw '035 falhou; não registar como aplicada.' }
supabase migration repair --project-ref $ProductionProjectRef --status applied 035
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível registar 035 no histórico.' }
```

**036**

```powershell
& $Psql @PsqlArgs --file .\supabase\migrations\036_plan_item_progress.sql
if ($LASTEXITCODE -ne 0) { throw '036 falhou; não registar como aplicada.' }
supabase migration repair --project-ref $ProductionProjectRef --status applied 036
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível registar 036 no histórico.' }
```

**038** (037 continua pendente):

```powershell
& $Psql @PsqlArgs --file .\supabase\migrations\038_onboarding_completed_auth_scope.sql
if ($LASTEXITCODE -ne 0) { throw '038 falhou; não registar como aplicada.' }
supabase migration repair --project-ref $ProductionProjectRef --status applied 038
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível registar 038 no histórico.' }
```

Depois de cada passo, conferir o resultado da migração e correr a verificação
da secção seguinte. A aplicação manual seguida de `migration repair` é uma
exceção controlada para não aplicar 037; alterações remotas feitas sem reparar
o histórico deixam o projeto fora de sincronia com o CLI.

## d) Verificações pós-aplicação

Executar os SQLs no SQL Editor do projeto confirmado ou com o mesmo `psql`:

```powershell
& $Psql @PsqlArgs --file .\supabase\verification\verify_035.sql
if ($LASTEXITCODE -ne 0) { throw 'Verificação de 035 falhou.' }
```

- **035:** as quatro tabelas existem com RLS ativo; `onboarding.timezone` é
  `text NOT NULL DEFAULT 'Africa/Luanda'`; as policies e
  `onboarding_completed(uuid)` estão presentes.
- **036:** `aula_titulo`, `curso`, `descricao` e `review_required` aparecem com
  os tipos esperados; `planned_completed_videos_not_reconciled` deve ser zero.
- **038:** `checks_authenticated_caller` e `checks_profile_ownership` devem
  ser `true`; `authenticated_can_execute` deve ser `true` e `anon_can_execute`
  deve ser `false`.

Ficheiros com todas as queries:
[verify_035.sql](../supabase/verification/verify_035.sql),
[verify_036.sql](../supabase/verification/verify_036.sql) e
[verify_038.sql](../supabase/verification/verify_038.sql).
No fim, a tabela de histórico deve mostrar 035, 036 e 038 aplicadas, com **037
ausente**.

## e) Rollback

Os scripts estão em `supabase/rollback/`. Antes de qualquer rollback, parar o
deploy, confirmar o projeto e preservar o backup. Reverter na ordem inversa:
038 → 036 → 035. Depois de cada ficheiro executar `migration repair` com
`--status reverted` para a mesma versão e confirmar o histórico.

Exemplo de execução (substituir o nome do ficheiro por cada rollback):

```powershell
& $Psql @PsqlArgs --file .\supabase\rollback\rollback_038.sql
if ($LASTEXITCODE -ne 0) { throw 'Rollback 038 falhou.' }
supabase migration repair --project-ref $ProductionProjectRef --status reverted 038
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível corrigir o histórico de 038.' }
```

- **038:** `rollback_038.sql` restaura o corpo original da 035. Isso reabre a
  possibilidade de um utilizador autenticado consultar o estado de onboarding
  de outro UUID. É uma regressão de segurança; preferir uma correção forward e
  executar este rollback apenas após decisão explícita.
- **036:** `rollback_036.sql` remove as quatro colunas acrescentadas. Os estados
  `completed`/timestamps escritos pelo backfill são mantidos, pois representam
  progresso já presente nas fontes antigas. A reversão exata desse DML exige
  restaurar o backup completo.
- **035:** `rollback_035.sql` restaura as policies legadas e remove tabelas,
  policies, índices e função da 035. É **destrutivo**: apaga onboarding e
  planos criados desde o release. Executar só com backup e aceitação explícita.

Os scripts SQL também têm transação. Não executar rollback da 035 enquanto
037 estiver aplicada, pois 037 acrescenta triggers sobre `onboarding`.

## f) Render: variáveis e reversão do frontend

No serviço Render ligado à branch de release, definir no ambiente de **build**:

| Variável | Valor |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase de produção |
| `VITE_SUPABASE_ANON_KEY` | chave pública/anon do mesmo projeto |
| `VITE_PUBLIC_APP_URL` | origem canónica do site, sem caminho |
| `VITE_ENABLE_PUSH` | `false` |

O build e a suite local foram validados com `VITE_ENABLE_PUSH=false`. O valor
remoto do Render não foi consultado; confirmar que está explicitamente como
`false` antes de publicar. Não adicionar service-role key, secrets de Edge
Functions nem chave VAPID privada ao frontend. Para o serviço estático, confirmar
`npm ci`, `npm run build` e diretório publicado `dist`.
`VITE_ENABLE_FIREBASE_LEGACY_READ` deve ficar ausente ou `false`; só definir
`VITE_LEGACY_READ_URL` e as variáveis `VITE_FIREBASE_*` se a leitura legada
servidora estiver deliberadamente ativa. `VITE_VAPID_PUBLIC_KEY` não é
necessária na Fase 1.

Depois de as três migrações e respetivas verificações passarem, iniciar o
deploy manual no Render. Para voltar ao frontend anterior: no Dashboard do
serviço, abrir **Deploys → Manual Deploy → Deploy a specific commit**, escolher
o último commit conhecido como bom e confirmar. O Render desativa auto-deploys
ao publicar um commit específico; manter isso assim até decidir reativá-lo.
Não fazer rollback do banco só por causa de um problema visual do frontend.

## g) Smoke test com duas contas

Usar contas de teste autorizadas, nunca alterar progresso de alunos reais.

1. **Conta antiga:** tem progresso de aulas/trilhas e ainda não tem linha em
   `onboarding`. Confirmar login, redirecionamento para onboarding, persistência
   entre passos e conclusão sem erros.
2. Confirmar que o plano da conta antiga é criado e que os vídeos já concluídos
   que aparecem no plano nascem como `completed`, mantendo os timestamps de
   `lesson_progress` quando disponíveis.
3. **Conta nova:** sem progresso anterior. Completar onboarding, atualizar a
   página e confirmar que não volta ao onboarding; confirmar plano, dias e
   itens.
4. Nas duas contas, abrir Ofensiva, completar uma aula/exercício de teste,
   confirmar avanço esperado do foguinho e conclusão dos itens do plano.
5. Abrir Cursos, navegar por curso/módulo/aula e confirmar que o progresso e
   os estados de conclusão aparecem.
6. Abrir estes URLs antigos; cada um deve redirecionar para `/ofensiva`:
   `/chat`, `/laboratorio` e
   `/cursos/<courseId>/modulo/<moduleId>/lab`.
7. Repetir refresh em rotas internas e confirmar que sessão e navegação não
   ficam em loop.

## h) Fora da Fase 1: push (Fase 2)

Não aplicar 037, não publicar Edge Functions de push, não configurar secrets
ou Vault e não ativar cron nesta fase. Manter `VITE_ENABLE_PUSH=false`.

Para a Fase 2, após decisão e backup próprios:

1. Aplicar 037 separadamente e verificar colunas, funções, eventos e o job
   `foguinho-streak-job`; reparar o histórico como `applied 037`.
2. Configurar `app.settings.supabase_functions_url`, Vault
   (`push_dispatch_secret`, `streak_job_secret`) e secrets das funções.
3. Publicar `push-dispatch` e `streak-job` com `--no-verify-jwt`; publicar
   `push-subscribe` e `push-send` mantendo verificação JWT.
4. Fazer build/deploy posterior com `VITE_ENABLE_PUSH=true` e
   `VITE_VAPID_PUBLIC_KEY`; testar conclusão de exercício, quase perda do
   foguinho e retoma do streak com contas dedicadas.

Antes de qualquer `supabase db push` futuro, inspecionar
`supabase migration list` e `supabase db push --dry-run`; continuar apenas se
a lista de migrações pendentes for exatamente a que foi aprovada.

Usar também o
[runbook de staging](./staging-runbook.md) como referência de secrets e testes.
