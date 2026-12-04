-- The scheduled request is created in migration 037, after the dynamic
-- project URL and Vault-secret checks are installed.
select cron.unschedule(jobid) from cron.job where jobname = 'foguinho-streak-job';
