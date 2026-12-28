-- Section 97: the nightly copy's own database sign-in. It reads every table and writes only System health's job lines (job_runs).
-- Run it in the API's Shell on Render (docs/backups/setup.md), again after a restore from a nightly copy. Running it twice is safe.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'workspace_backup') THEN CREATE ROLE workspace_backup LOGIN; END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO workspace_backup', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO workspace_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO workspace_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO workspace_backup;
-- Tables that later versions add.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO workspace_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO workspace_backup;
GRANT INSERT, UPDATE ON job_runs TO workspace_backup;
