import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Optional module path lets this run with an isolated temporary installation.
const moduleName = process.env.PGLITE_MODULE_PATH
  ? pathToFileURL(process.env.PGLITE_MODULE_PATH).href
  : "@electric-sql/pglite";
const { PGlite } = await import(moduleName);
const db = new PGlite();
try {
  // Only Supabase's platform-owned Auth objects are stubbed. Migrations, RLS,
  // constraints, triggers and seat RPCs execute in the real PostgreSQL engine.
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, service_role;
  `);
  for (const name of (await readdir("supabase/migrations")).filter((n) => n.endsWith(".sql")).sort()) {
    if (name === "20261222150000_admin_scope_and_roles.sql") {
      await db.exec(`
        INSERT INTO global.classes(id,generation,class_number) OVERRIDING SYSTEM VALUE VALUES (890001,99998,1);
        INSERT INTO global.users(id,class_id,username,role,member_type) OVERRIDING SYSTEM VALUE
          VALUES (890001,890001,'__upgrade_probe','teacher','TEACHER');
      `);
    }
    if (process.argv.includes("--missing-group-constraint") && name === "20261222110000_seat_management.sql") {
      await db.exec("ALTER TABLE global.seat_groups DROP CONSTRAINT ck_seat_groups_distinct_members");
    }
    await db.exec(await readFile(`supabase/migrations/${name}`, "utf8"));
    if (name === "20261222150000_admin_scope_and_roles.sql") {
      const result = await db.query("SELECT role,class_id FROM global.users WHERE id=890001");
      if (result.rows[0]?.role !== "teacher" || result.rows[0]?.class_id !== 890001) {
        throw new Error("Role upgrade did not preserve the existing user.");
      }
      await db.exec("DELETE FROM global.users WHERE id=890001; DELETE FROM global.classes WHERE id=890001;");
      console.log("Passed existing user preservation during role upgrade");
    }
    console.log(`Applied ${name}`);
  }
  for (const name of (await readdir("supabase/tests")).filter((n) => n.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`supabase/tests/${name}`, "utf8"));
    console.log(`Passed ${name}`);
  }
  await db.exec("BEGIN READ ONLY");
  const inventory = await db.query(await readFile("supabase/inspect-existing-schema.sql", "utf8"));
  if (!inventory.rows[0]?.schema_inventory?.tables?.length) {
    throw new Error("Schema inventory returned no tables.");
  }
  await db.exec("ROLLBACK");
  console.log("Passed read-only schema inventory");
  if (process.argv.includes("--rebuild")) {
    const schemaOid = (await db.query("SELECT oid FROM pg_namespace WHERE nspname = 'global'")).rows[0].oid;
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff');
      CREATE TABLE public.seatbeat_reset_probe(id integer);
      INSERT INTO public.seatbeat_reset_probe VALUES (1);
      INSERT INTO global.classes(generation, class_number) VALUES (1, 1);
      CREATE FUNCTION global.reset_probe() RETURNS integer LANGUAGE sql AS 'SELECT 1';
    `);
    const numbered = (await readdir("supabase")).filter((n) => /^[0-9]_.*\.sql$/.test(n)).sort();
    if (numbered.length !== 10) throw new Error("Expected numbered SQL files 0 through 9.");
    for (let cycle = 1; cycle <= 2; cycle++) {
      for (const name of numbered) {
        await db.exec(await readFile(`supabase/${name}`, "utf8"));
        if (name.startsWith("0_")) {
          const result = await db.query(`SELECT
            (SELECT oid FROM pg_namespace WHERE nspname = 'global') AS schema_oid,
            (SELECT count(*)::integer FROM pg_tables WHERE schemaname = 'global') AS table_count,
            (SELECT count(*)::integer FROM auth.users WHERE id = 'ffffffff-ffff-ffff-ffff-ffffffffffff') AS auth_count,
            (SELECT count(*)::integer FROM public.seatbeat_reset_probe) AS public_count`);
          const state = result.rows[0];
          if (state.schema_oid !== schemaOid || state.table_count !== 0 || state.auth_count !== 1 || state.public_count !== 1) {
            throw new Error("Reset did not preserve schema/Auth/public boundaries.");
          }
        }
      }
      await db.exec(await readFile("supabase/6_admin_scope_and_roles.sql", "utf8"));
      await db.exec(await readFile("supabase/7_allow_common_dashboard_links.sql", "utf8"));
      await db.exec(await readFile("supabase/tests/access-control.sql", "utf8"));
      console.log(`Passed numbered rebuild cycle ${cycle}, preserved schema/Auth/public, and access control`);
    }
  }
} catch (error) {
  console.error({ message: error.message, code: error.code, detail: error.detail, where: error.where });
  process.exitCode = 1;
} finally {
  await db.close();
}
