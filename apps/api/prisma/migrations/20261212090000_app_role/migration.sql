-- Row-level security must hold even when the connecting user may bypass it (Neon's default
-- owner role has BYPASSRLS). `withOrg` and `withPartner` switch to this role for the length of
-- their transaction (SET LOCAL ROLE), so the org and partner policies always apply.
-- `asSystem` keeps the connecting role and sets app.bypass_rls instead.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgos_app') THEN
    CREATE ROLE pgos_app NOLOGIN NOBYPASSRLS NOINHERIT;
  END IF;
END $$;

GRANT pgos_app TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO pgos_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pgos_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO pgos_app;
REVOKE ALL ON TABLE "_prisma_migrations" FROM pgos_app;
-- Tables and sequences created by later migrations (run by this same user) get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pgos_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO pgos_app;
