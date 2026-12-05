# Checklist de lançamento — Fase 1

## ANTES
- [ ] Render Dashboard → serviço → **Settings → Auto-Deploy → Off**; confirmar branch ligada.
- [ ] Escolher hora de pouco uso e avisar os alunos no grupo de WhatsApp.
- [ ] Fazer o backup conforme [runbook](./release-fase1.md); validar e guardar hash:
  ```powershell
  $BackupItem=Get-Item $BackupFile -ErrorAction Stop
  if ($BackupItem.Length -le 0) { throw 'Backup vazio; parar.' }
  $BackupItem | Select FullName,Length,LastWriteTime
  Get-FileHash $BackupFile -Algorithm SHA256
  ```
- [ ] Confirmar `pg_dump.exe`, `pg_restore.exe`, `psql.exe` e Supabase CLI no `PATH`.
- [ ] Abrir os [rollbacks](../supabase/rollback/) e rever riscos; **não executar**.
- [ ] No Render, confirmar `VITE_ENABLE_PUSH=false`.

## CONFIRMAR
- [ ] Definir ligação no PowerShell (password será pedida):
  ```powershell
  $ErrorActionPreference='Stop'
  $ProductionProjectRef=Read-Host 'Project ref de produção'
  $DbHost=Read-Host 'Host PostgreSQL'; $DbPort=Read-Host 'Porta'; $DbUser=Read-Host 'Utilizador'
  $Psql=(Get-Command psql.exe -ErrorAction Stop).Source
  $PsqlArgs=@('--host',$DbHost,'--port',$DbPort,'--username',$DbUser,'--dbname','postgres','--password','--set','ON_ERROR_STOP=1')
  & $Psql @PsqlArgs --command "SELECT version,name FROM supabase_migrations.schema_migrations WHERE version IN ('035','036','037','038') ORDER BY version;"
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao confirmar histórico.' }
  ```
- [ ] Query acima deve devolver **zero linhas**; caso contrário, parar.

## EXECUTAR
Executar uma de cada vez: aplicar → verificar o resultado → registar; parar em
qualquer erro. Não usar `supabase db push`.

```powershell
# 035: conferir timezone e policies em verify_035.sql
& $Psql @PsqlArgs --file .\supabase\migrations\035_onboarding_study_plan.sql
if ($LASTEXITCODE -ne 0) { throw '035 falhou; parar.' }
& $Psql @PsqlArgs --file .\supabase\verification\verify_035.sql
if ($LASTEXITCODE -ne 0) { throw 'verify_035 falhou; parar.' }
# Inspecionar resultados; só continuar se corretos.
supabase migration repair --project-ref $ProductionProjectRef --status applied 035
if ($LASTEXITCODE -ne 0) { throw 'Registo de 035 falhou; parar.' }

# 036: planned_completed_videos_not_reconciled deve ser 0
& $Psql @PsqlArgs --file .\supabase\migrations\036_plan_item_progress.sql
if ($LASTEXITCODE -ne 0) { throw '036 falhou; parar.' }
& $Psql @PsqlArgs --file .\supabase\verification\verify_036.sql
if ($LASTEXITCODE -ne 0) { throw 'verify_036 falhou; parar.' }
# Inspecionar resultados; só continuar se o contador for 0.
supabase migration repair --project-ref $ProductionProjectRef --status applied 036
if ($LASTEXITCODE -ne 0) { throw 'Registo de 036 falhou; parar.' }

# 038: os quatro resultados em verify_038.sql devem corresponder ao esperado
& $Psql @PsqlArgs --file .\supabase\migrations\038_onboarding_completed_auth_scope.sql
if ($LASTEXITCODE -ne 0) { throw '038 falhou; parar.' }
& $Psql @PsqlArgs --file .\supabase\verification\verify_038.sql
if ($LASTEXITCODE -ne 0) { throw 'verify_038 falhou; parar.' }
# Inspecionar resultados; só continuar se forem true/true/true/false.
supabase migration repair --project-ref $ProductionProjectRef --status applied 038
if ($LASTEXITCODE -ne 0) { throw 'Registo de 038 falhou; parar.' }
```

## PUBLICAR
- [ ] Depois da aprovação, executar `git push origin main`.
- [ ] Render → **Deploys → Manual Deploy → Deploy a specific commit**; selecionar o commit da `main` e esperar o build.

## SMOKE TEST
- [ ] Conta antiga com progresso: concluir onboarding e confirmar plano reconciliado, sem perda de progresso.
- [ ] Conta nova: onboarding, plano, Ofensiva/foguinho e Cursos.
- [ ] Redirects antigos de Tutor IA/Laboratório: `/chat`, `/laboratorio` e `/cursos/<courseId>/modulo/<moduleId>/lab`.

## SE FALHAR
- [ ] Primeiro reverter o deploy no Render; só depois avaliar rollback de 035/036 com backup.
- [ ] Evitar rollback de 038: reintroduz a falha de segurança. Push/037 fica fora da Fase 1.
