-- Read-only inventory. Run in Supabase SQL Editor and share the single JSON cell.
-- Includes schema metadata only: no application rows, credentials, or Auth users.
SELECT jsonb_build_object(
  'tables', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'schema', n.nspname, 'name', c.relname,
      'rls_enabled', c.relrowsecurity, 'rls_forced', c.relforcerowsecurity
    ) ORDER BY n.nspname, c.relname), '[]'::jsonb)
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('global', 'public') AND c.relkind IN ('r', 'p')
  ),
  'columns', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'schema', table_schema, 'table', table_name, 'name', column_name,
      'type', udt_name, 'nullable', is_nullable, 'identity', is_identity
    ) ORDER BY table_schema, table_name, ordinal_position), '[]'::jsonb)
    FROM information_schema.columns WHERE table_schema IN ('global', 'public')
  ),
  'constraints', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'schema', n.nspname, 'table', c.relname, 'name', con.conname,
      'definition', pg_get_constraintdef(con.oid)
    ) ORDER BY n.nspname, c.relname, con.conname), '[]'::jsonb)
    FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('global', 'public')
  ),
  'indexes', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'schema', schemaname, 'table', tablename, 'name', indexname, 'definition', indexdef
    ) ORDER BY schemaname, tablename, indexname), '[]'::jsonb)
    FROM pg_indexes WHERE schemaname IN ('global', 'public')
  ),
  'functions', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'schema', n.nspname, 'name', p.proname,
      'arguments', pg_get_function_identity_arguments(p.oid),
      'security_definer', p.prosecdef
    ) ORDER BY n.nspname, p.proname), '[]'::jsonb)
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('global', 'public') AND p.prokind = 'f'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
        AND d.objid = p.oid AND d.deptype = 'e')
  ),
  'triggers', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'schema', n.nspname, 'table', c.relname, 'name', t.tgname,
      'definition', pg_get_triggerdef(t.oid)
    ) ORDER BY n.nspname, c.relname, t.tgname), '[]'::jsonb)
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('global', 'public') AND NOT t.tgisinternal
  ),
  'policies', (
    SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY schemaname, tablename, policyname), '[]'::jsonb)
    FROM pg_policies p WHERE schemaname IN ('global', 'public')
  ),
  'table_grants', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'schema', table_schema, 'table', table_name, 'role', grantee, 'privilege', privilege_type
    ) ORDER BY table_schema, table_name, grantee, privilege_type), '[]'::jsonb)
    FROM information_schema.table_privileges WHERE table_schema IN ('global', 'public')
      AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
  ),
  'realtime_tables', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('schema', schemaname, 'table', tablename)
      ORDER BY schemaname, tablename), '[]'::jsonb)
    FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
      AND schemaname IN ('global', 'public')
  )
) AS schema_inventory;
