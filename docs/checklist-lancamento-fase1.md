# Checklist de lançamento — Fase 1

## ANTES

- [ ] Confirmar qual branch está ligada ao serviço; no Render Dashboard, abrir
  o serviço → **Settings** → **Auto-Deploy** → **Off**.
- [ ] Escolher hora de pouco uso e avisar os alunos no grupo de WhatsApp.
- [ ] Fazer o backup da produção conforme [release-fase1.md](./release-fase1.md).
- [ ] Confirmar que `$BackupFile` existe, tem tamanho razoável e guardar o hash:

  ```powershell
  Get-Item $BackupFile | Select-Object FullName, Length, LastWriteTime
  Get-FileHash $BackupFile -Algorithm SHA256
  ```

- [ ] Confirmar `pg_dump.exe`, `pg_restore.exe`, `psql.exe` e Supabase CLI no `PATH`.
- [ ] Abrir a janela de rollback e rever os riscos; **não executar**:
  [rollback 038](../supabase/rollback/rollback_038.sql),
  [rollback 036](../supabase/rollback/rollback_036.sql),
  [rollback 035](../supabase/rollback/rollback_035.sql).
- [ ] No ambiente de build do Render, confirmar `VITE_ENABLE_PUSH=false`.

## CONFIRMAR

- [ ] Confirmar o project ref e configurar a ligação PostgreSQL em PowerShell:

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

- [ ] Provar que 035–038 ainda não estão aplicadas; o resultado esperado é zero linhas:

  ```powershell
  & $Psql @PsqlArgs --command "SELECT version, name FROM supabase_migrations.schema_migrations WHERE version IN ('035','036','037','038') ORDER BY version;"
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível confirmar o histórico; parar.' }
  ```

## EXECUTAR

Executar uma migração de cada vez. Se o SQL ou a verificação falhar, parar e
reconciliar; **não** executar `supabase db push`.

### 035

```powershell
& $Psql @PsqlArgs --file .\supabase\migrations\035_onboarding_study_plan.sql
if ($LASTEXITCODE -ne 0) { throw '035 falhou; parar.' }
& $Psql @PsqlArgs --file .\supabase\verification\verify_035.sql
if ($LASTEXITCODE -ne 0) { throw 'Verificação 035 falhou; parar.' }
supabase migration repair --project-ref $ProductionProjectRef --status applied 035
if ($LASTEXITCODE -ne 0) { throw 'Registo de 035 falhou; parar.' }
```

### 036

```powershell
& $Psql @PsqlArgs --file .\supabase\migrations\036_plan_item_progress.sql
if ($LASTEXITCODE -ne 0) { throw '036 falhou; parar.' }
& $Psql @PsqlArgs --file .\supabase\verification\verify_036.sql
if ($LASTEXITCODE -ne 0) { throw 'Verificação 036 falhou; parar.' }
supabase migration repair --project-ref $ProductionProjectRef --status applied 036
if ($LASTEXITCODE -ne 0) { throw 'Registo de 036 falhou; parar.' }
```

### 038

```powershell
& $Psql @PsqlArgs --file .\supabase\migrations\038_onboarding_completed_auth_scope.sql
if ($LASTEXITCODE -ne 0) { throw '038 falhou; parar.' }
& $Psql @PsqlArgs --file .\supabase\verification\verify_038.sql
if ($LASTEXITCODE -ne 0) { throw 'Verificação 038 falhou; parar.' }
supabase migration repair --project-ref $ProductionProjectRef --status applied 038
if ($LASTEXITCODE -ne 0) { throw 'Registo de 038 falhou; parar.' }
```

## PUBLICAR

- [ ] Depois de aprovar este lançamento, executar `git push origin main`.
- [ ] No Render Dashboard, abrir **Deploys** → **Manual Deploy** → **Deploy a
  specific commit**; selecionar o commit da `main` e esperar que o build termine.
- [ ] Confirmar que o build usou `VITE_ENABLE_PUSH=false`.

## SMOKE TEST

- [ ] Conta antiga com progresso: concluir onboarding; confirmar que o progresso antigo permanece e aparece reconciliado no plano.
- [ ] Conta nova: concluir onboarding; confirmar plano, Ofensiva/foguinho e Cursos.
- [ ] Confirmar redirects dos URLs antigos de Tutor IA e Laboratório: `/chat`,
  `/laboratorio` e `/cursos/<courseId>/modulo/<moduleId>/lab`.

## SE FALHAR

- [ ] Primeiro reverter o deploy no Render para o deploy anterior.
- [ ] Só depois avaliar rollback de 035/036, com backup e decisão explícita.
- [ ] Evitar rollback de 038: reintroduz a falha de segurança de escopo de onboarding.
- [ ] Não aplicar nem ativar push (037, Edge Functions, secrets ou cron) nesta fase.
