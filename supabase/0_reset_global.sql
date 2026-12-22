-- DESTRUCTIVE: permanently removes every table and its data in global.
-- Also removes custom global functions/procedures so they can be rebuilt.
-- Keeps the global schema itself, public, and Supabase Auth accounts.
-- CASCADE removes dependent objects too. Execute only when resetting this app.
BEGIN;

DO $$
DECLARE item record;
BEGIN
  FOR item IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'global' AND c.relkind IN ('r', 'p')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
        AND d.objid = c.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('DROP TABLE IF EXISTS global.%I CASCADE', item.relname);
  END LOOP;
END $$;

DO $$
DECLARE item record;
BEGIN
  FOR item IN
    SELECT p.proname, p.prokind, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'global' AND p.prokind IN ('f', 'p')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
        AND d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('DROP %s IF EXISTS global.%I(%s) CASCADE',
      CASE WHEN item.prokind = 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END,
      item.proname, item.args);
  END LOOP;
END $$;

COMMIT;
