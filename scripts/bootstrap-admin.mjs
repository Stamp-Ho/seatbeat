import { createClient } from "@supabase/supabase-js";
import { existsSync } from "node:fs";
import { describeBootstrapError } from "./lib/bootstrap-error.mjs";

let stage = "환경 변수 불러오기";
const secrets = () => [process.env.SUPABASE_SERVICE_ROLE_KEY,
  process.env.BOOTSTRAP_ADMIN_PASSWORD, process.env.INITIAL_USER_PASSWORD];
function beginStage(label) {
  stage = label;
  console.log(`[관리자 생성] ${label}`);
}

async function main() {
  // Existing process variables take priority; local configuration precedes .env.
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  beginStage("환경 변수 확인");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const required = { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key,
    BOOTSTRAP_ADMIN_USERNAME: username, BOOTSTRAP_ADMIN_PASSWORD: password };
  const missing = Object.keys(required).filter((name) => !required[name]);
  if (missing.length) throw new Error(`필수 환경 변수가 없습니다: ${missing.join(", ")}`);
  if (password.length < 8) throw new Error("BOOTSTRAP_ADMIN_PASSWORD는 8자 이상이어야 합니다.");

  const admin = createClient(url, key, {
    db: { schema: "global" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  beginStage("global.users 관리자 존재 여부 조회");
  // GET retains PostgREST's JSON error body (HEAD can yield an empty error).
  const { count, error: lookupError } = await admin.from("users")
    .select("id", { count: "exact" })
    .eq("role", "super_admin")
    .eq("status", "ACTIVE")
    .limit(1);
  if (lookupError) throw lookupError;
  if (count === null) throw new Error("관리자 수를 확인할 수 없습니다. API 응답을 확인해 주세요.");
  if (count !== 0) {
    throw new Error("An active super_admin already exists. Bootstrap was not performed.");
  }

  // Keep identical to utils/auth/virtual-email.ts so name-based login works.
  const email = `seatbeat_${Buffer.from(username, "utf8").toString("hex")}@seatbeat.local`;
  beginStage("Supabase Auth 계정 생성");
  const { data, error: authError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { username },
  });
  if (authError) throw authError;
  if (!data.user) throw new Error("Auth 계정 생성 응답에 사용자가 없습니다.");
  beginStage("global.users 관리자 프로필 생성");
  const { error: profileError } = await admin.from("users").insert({
    username, email, auth_user_id: data.user.id,
    role: "super_admin", class_id: null, status: "ACTIVE",
  });
  if (profileError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(data.user.id);
    if (cleanupError) {
      throw new Error(`프로필 생성 실패:\n${describeBootstrapError(profileError, secrets())}\nAuth 계정 정리도 실패했습니다:\n${describeBootstrapError(cleanupError, secrets())}\n재시도 전에 Auth 대시보드를 확인해 주세요.`);
    }
    throw profileError;
  }
  console.log("Initial super_admin created. Sign in with the configured name and password.");
}

main().catch((error) => {
  console.error(`[관리자 생성 실패] ${stage}\n${describeBootstrapError(error, secrets())}`);
  process.exitCode = 1;
});
