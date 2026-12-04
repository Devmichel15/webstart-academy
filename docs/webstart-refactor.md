# WebStart refactor: release and validation notes

This document records the onboarding, study-plan, course/journey, and push
notification decisions in the refactor. The database migrations described here
have **not** been applied to any Supabase project. Any Supabase-project
validation and initial deployment must target development; do not apply these
migrations to production ahead of the matching UI release.

## Decisions

- The new onboarding is the required learning-profile gate. The old assessment
  data remains intact, but completing the old assessment does not complete the
  new onboarding; existing learners complete the new flow once.
- Lessons remain static data identified by stable slugs. The plan generator
  only selects lessons present in that catalog. Mobile and Cybersecurity are
  marked “Coming soon”; those interests are retained while a Web plan is made.
- The catalog had no real exercises. Only seven-day Web plans have one
  practical mini-challenge per day, explicitly marked as needing review. No
  other exercises were fabricated.
- Journey completion requires every item in that day to be complete. Course
  lesson progress is shared with the Journey.
- Push reuses the existing subscription, event outbox, `push-dispatch`, and
  streak-job infrastructure. It does not create a second delivery pipeline.
- Exercise-completion pushes exclude the actor, respect the learner's
  preference, only target learners who have not studied that local day, and
  are capped at one or two per learner per day. Delivery claims are idempotent
  per recipient and event.
- Near-loss and lost-streak notifications are only for the learner. The job
  uses the onboarding study time and timezone (default `Africa/Luanda`), and
  a streak advances only after the plan day is fully completed.
- Delivery claims are written before inbox/push delivery and are not released
  on send failure; do not assume automatic retries. Validate failure handling
  and monitor provider/function logs during rollout.
- The AI Tutor and Laboratory pages/routes were removed; existing database
  tables and lesson/project editors were retained.
- Tests use local fakes and do not call a live Supabase project.

## Migrations 035–037

| Migration | Purpose |
| --- | --- |
| `035_onboarding_study_plan.sql` | Adds onboarding and study-plan tables, constraints and indexes; defines `onboarding_completed()`; enables RLS and gates plan, plan-item, lesson-progress, quiz, and course-completion access on completed onboarding. |
| `036_plan_item_progress.sql` | Adds mini-challenge description/review metadata and backfills planned video items from `lesson_progress` and legacy `profiles.completed_lessons`. The plan generator also reconciles completions when creating a new plan. |
| `037_engagement_push_notifications.sql` | Adds the exercise-push preference, onboarding timezone and study-start timestamp; creates `notificacoes_enviadas` and the rate-limit/idempotency claim RPCs; adds exercise-completion outbox enqueueing and study-start registration; replaces the old streak cron URL fallback with a 15-minute job that requires the configured project URL and Vault secret. |
| `038_onboarding_completed_auth_scope.sql` | Restricts `onboarding_completed(uuid)` to the authenticated owner of the supplied profile; leaves migration 035 unchanged. |

Migration 035 intentionally blocks writes to protected learning-progress
tables until onboarding is complete. Deploy it only with the matching
onboarding UI and backend.

All 203 existing accounts without an onboarding row will be redirected through
the new onboarding before protected progress becomes available. Their stored
progress is not deleted, but they cannot read or write it until onboarding is
completed.

Migration 036 backfills plan rows that already exist when it runs. New plans
also reconcile video items against `lesson_progress` and legacy
`profiles.completed_lessons` at creation time. The modern `completed_at`
timestamp is preserved. The legacy array has no per-lesson timestamp, so a
legacy-only completion receives the reconciliation time; the original progress
record is not deleted or rewritten.

The new onboarding/plan tables and `notificacoes_enviadas` have RLS enabled and
owner/service-role access policies or grants. Migration 035's original `onboarding_completed(uuid)` was callable for any
profile ID. Migration 038 replaces the function with an authenticated-owner
check, using `user_is_profile_owner()` to support migrated profile IDs that
differ from `auth.uid()`. Apply 035 and 038 in one release window; do not leave
035 exposed without 038.
The new `exercise_activity_enabled` preference defaults to `true`, including
for existing push-preference rows; confirm that this default matches the
intended consent/product behavior.

**Cron safety:** migration 034 now only unschedules the historical
`foguinho-streak-job`; it does not schedule a fixed URL. Migration 037 creates
the 15-minute job using `app.settings.supabase_functions_url` and a Vault
secret. Configure and verify the setting for the intended project before
enabling the job.

## Configuration and secrets

Configure these only for the intended environment. Never put service-role keys
or private VAPID keys in frontend variables.

### Supabase database/Vault

- `app.settings.supabase_functions_url`: base URL of the **same** Supabase
  project, without `/functions/v1`.
- Vault secret `push_dispatch_secret`: shared value matching the Edge Function
  secret `PUSH_DISPATCH_SECRET`.
- Vault secret `streak_job_secret`: shared value matching the Edge Function
  secret `STREAK_JOB_SECRET`.
- Ensure `pg_cron`, `pg_net`, and Vault are enabled. Migration 037 schedules
  `foguinho-streak-job` every 15 minutes.

### Supabase Edge Function secrets

- Required for Web Push: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and
  `VAPID_SUBJECT`. The public/private pair must match. The private key remains
  server-side.
- Required for internal jobs: `PUSH_DISPATCH_SECRET` and `STREAK_JOB_SECRET`,
  each matching its same-purpose Vault secret above.
- Optional `EXERCISE_PUSH_DAILY_LIMIT`: `1` or `2`; defaults to `1`.
- Optional `PUSH_ENDPOINT_ALLOWLIST`: restricts accepted push endpoint hosts.
- Optional streak-job tuning:
  - `STREAK_DEFAULT_STUDY_TIME`: `HH:mm`, defaults to `19:00`.
  - `STREAK_NEAR_LOSS_DELAY_MINUTES`: defaults to `60`; valid range `0–360`.
  - `STREAK_LOST_DAILY_DAYS`: defaults to `4`; valid range `3–5`.
  - `STREAK_LOST_WEEKLY_INTERVAL_DAYS`: defaults to `7`; valid range `7–14`.
  - `STREAK_LOST_MAX_DAYS`: defaults to `28`; valid range `14–56`.

### Frontend

- Required in the frontend build environment: `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY`.
- `VITE_VAPID_PUBLIC_KEY`: the public VAPID key corresponding to the Edge
  Function secrets. It is public by design; do not expose the private key.
- Set `VITE_PUBLIC_APP_URL` to the canonical production origin. The current
  code fallback is `https://webstart-academy.onrender.com`.

### Supabase Auth redirects

- Set **Site URL** to the canonical production origin.
- Add the production origin with `/**` to **Redirect URLs** (for example,
  `https://webstart-academy.onrender.com/**` if that is still the deployed
  host). Add localhost and preview origins only when they are actively used.
- The production host cannot be independently confirmed from the repository;
  verify it in the hosting provider before saving these values.

`YOUTUBE_DATA_API_KEY` is only used by the optional lesson-duration sync
script; it is not required for this refactor's runtime or push delivery.

## Validation status and remaining checks

- Final full Vitest run: 53 files / 479 tests passed.
- The streak eligibility test is
  `streakJobSelection.test.js` — “não envia push sem plano ativo ou onboarding
  concluído”; the colleague-push idempotency test is
  `notificationDelivery.test.js` — “envia push de colega no máximo uma vez por
  exercício e aluno”.
- The production build passed and transformed 2,888 modules. It still reports
  large chunks, an ineffective dynamic import in `src/data/modules/index.js`,
  and the deprecated PWA `inlineDynamicImports` option.
- ESLint reports 0 errors and 3 warnings, compared with 62 errors and 3
  warnings on `origin/main`. The remaining warnings are two missing hook
  dependencies in `src/contexts/ProgressContext.jsx` and a dependency list
  that cannot be statically verified in `src/hooks/useGsapReveal.js`.
- YouTube-duration sync has not been run against the network. The current
  lesson sources contain 321 lesson IDs, 160 with an empty duration. The sync
  script now scans all lesson catalog files, uses `YOUTUBE_DATA_API_KEY` when
  available, or reads public YouTube pages with spaced requests when no key is
  set. Its `--dry-run` mode does not write catalog files, but still performs
  read requests; the tests use mocked responses and make no network calls.
- The study-plan generator and progress totals estimate missing durations as
  15 minutes. Lesson detail screens show “Duração indisponível” rather than an
  empty label or “0 min” when no valid duration exists.
- A clean application of migrations 001–038 has not been verified. Docker is
  unavailable in the current environment (the Supabase CLI is installed), so
  `supabase start` / `supabase db reset` could not be run. `psql` is also
  unavailable. The SQL has not been validated against a live development
  database.
- Deno is unavailable here; Edge Functions have not been type-checked or
  deployed in a Deno runtime.
- Push delivery, Vault settings, cron execution, timezone behavior, migration
  ordering, and the complete deployment flow still need an end-to-end check in
  the development project.
- No migration or function has been applied/deployed to Supabase as part of
  this work.

## Release runbooks

Follow [staging-runbook.md](./staging-runbook.md) for staging deployment and
runtime checks, then [release-checklist.md](./release-checklist.md) for the
production sequence, migration-order limitation, backup, smoke test and
recovery path. Neither runbook has been executed against a Supabase project.
