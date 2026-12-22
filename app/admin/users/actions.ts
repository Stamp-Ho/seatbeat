"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/utils/auth";
import { requireClassAccess } from "@/utils/auth/guards";
import { getVirtualEmail } from "@/utils/auth/virtual-email";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";
import { canManageRole } from "@/utils/roles";
import { normalizeMattermostUsername } from "@/utils/mattermost";

type ManagedRole = "class_admin" | "user" | "song_admin" | "teacher";
type ManagedStatus = "ACTIVE" | "INACTIVE";
const managedRoles: readonly string[] = ["class_admin", "user", "song_admin", "teacher"];

async function requireUserManager() {
  const { status, profile } = await requireAuth();
  if (
    status !== "AUTHORIZED" ||
    !profile ||
    !["super_admin", "teacher", "class_admin", "song_admin"].includes(profile.role)
  ) {
    throw new Error("이 작업을 수행할 권한이 없습니다.");
  }

  return profile;
}

async function getManagedClassId(requestedClassId?: number) {
  const profile = await requireUserManager();

  if (profile.role !== "super_admin") {
    if (
      profile.class_id === null ||
      (requestedClassId !== undefined && requestedClassId !== profile.class_id)
    ) {
      throw new Error("담당 반 사용자만 관리할 수 있습니다.");
    }
    return profile.class_id;
  }

  if (!Number.isSafeInteger(requestedClassId) || !requestedClassId || requestedClassId < 1) {
    throw new Error("반을 선택해 주세요.");
  }

  return requestedClassId;
}

export async function bulkRegisterUsers(
  commaSeparatedNames: string,
  requestedClassId?: number,
) {
  const classId = await getManagedClassId(requestedClassId);
  const initialPassword = process.env.INITIAL_USER_PASSWORD;
  if (!initialPassword || initialPassword.length < 8) {
    throw new Error("INITIAL_USER_PASSWORD 환경 변수에 8자 이상의 초기 비밀번호를 설정해 주세요.");
  }

  await requireClassAccess(classId, { write: true });

  const names = Array.from(
    new Set(
      commaSeparatedNames
        .split(/[\s,]+/)
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  );
  if (names.length === 0) {
    throw new Error("등록할 이름을 입력해 주세요.");
  }

  const admin = createAdminClient();
  const results = { successCount: 0, failCount: 0, errors: [] as string[] };

  for (const username of names) {
    const email = getVirtualEmail(username);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: initialPassword,
      email_confirm: true,
      user_metadata: { username },
    });

    if (error || !data.user) {
      results.failCount++;
      results.errors.push(`${username}: ${error?.message ?? "Auth 계정 생성 실패"}`);
      continue;
    }

    const { error: profileError } = await admin.from("users").insert({
      class_id: classId,
      username,
      role: "user",
      status: "ACTIVE",
      auth_user_id: data.user.id,
      email,
    });

    if (profileError) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(data.user.id);
      results.failCount++;
      results.errors.push(
        cleanupError
          ? `${username}: 프로필 생성 실패 (${profileError.message}); Auth 정리도 실패 (${cleanupError.message})`
          : `${username}: 프로필 생성 실패 (${profileError.message})`,
      );
      continue;
    }

    results.successCount++;
  }

  revalidatePath("/admin");
  return results;
}

export async function getAllUsers(requestedClassId?: number | null) {
  const profile = await requireUserManager();
  const classId = profile.role === "super_admin" ? requestedClassId : profile.class_id;
  if (profile.role !== "super_admin" && requestedClassId != null && requestedClassId !== profile.class_id) {
    throw new Error("소속 반만 조회할 수 있습니다.");
  }
  if (classId != null) await requireClassAccess(classId);
  const supabase = await createClient();
  let query = supabase
    .from("users")
    .select("id, class_id, username, role, status, mattermost_username")
    .order("username", { ascending: true });
  if (classId != null) query = query.eq("class_id", classId);
  const { data, error } = await query;

  if (error) {
    throw new Error(`유저 목록 조회 실패: ${error.message}`);
  }

  return data;
}

export async function updateUserStatus(
  userId: number,
  role: ManagedRole,
  status: ManagedStatus,
) {
  const profile = await requireUserManager();
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error("올바르지 않은 사용자 ID입니다.");
  }
  if (!managedRoles.includes(role) || !["ACTIVE", "INACTIVE"].includes(status)) {
    throw new Error("올바르지 않은 역할 또는 상태입니다.");
  }
  if (!canManageRole(profile.role, role)) {
    throw new Error("본인보다 낮은 권한만 부여할 수 있습니다.");
  }

  const supabase = await createClient();
  await requireManagedTarget(userId);
  const { data, error } = await supabase
    .from("users")
    .update({ role, status })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`사용자 권한/상태 업데이트 실패: ${error.message}`);
  }
  if (!data) {
    throw new Error("사용자를 찾을 수 없거나 관리 권한이 없습니다.");
  }

  revalidatePath("/admin");
  return { success: true };
}

export async function resetUserPassword(userId: number) {
  await requireUserManager();
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error("올바르지 않은 사용자 ID입니다.");
  }

  const initialPassword = process.env.INITIAL_USER_PASSWORD;
  if (!initialPassword || initialPassword.length < 8) {
    throw new Error("INITIAL_USER_PASSWORD 환경 변수에 8자 이상의 초기 비밀번호를 설정해 주세요.");
  }
  await requireManagedTarget(userId);

  const admin = createAdminClient();
  const query = admin
    .from("users")
    .select("auth_user_id")
    .eq("id", userId);

  const { data: target, error: targetError } = await query.maybeSingle();
  if (targetError) {
    throw new Error(`사용자 조회 실패: ${targetError.message}`);
  }
  if (!target?.auth_user_id) {
    throw new Error("사용자에 연결된 Auth 계정을 찾을 수 없습니다.");
  }

  const { error } = await admin.auth.admin.updateUserById(target.auth_user_id, {
    password: initialPassword,
  });
  if (error) {
    throw new Error(`비밀번호 초기화 실패: ${error.message}`);
  }

  return { success: true };
}

export async function updateMattermostUsername(userId: number, value: string) {
  if (!Number.isSafeInteger(userId) || userId < 1 || typeof value !== "string") throw new Error("올바르지 않은 사용자 정보입니다.");
  await requireManagedTarget(userId);
  const username = normalizeMattermostUsername(value);
  const supabase = await createClient();
  const { data, error } = await supabase.from("users").update({ mattermost_username: username })
    .eq("id", userId).select("id").maybeSingle();
  if (error) throw new Error(`Mattermost 사용자명 저장 실패: ${error.message}`);
  if (!data) throw new Error("사용자를 찾을 수 없거나 관리 권한이 없습니다.");
  revalidatePath("/admin");
  return { success: true };
}

async function requireManagedTarget(userId: number) {
  const profile = await requireUserManager();
  const supabase = await createClient();
  const { data: target, error } = await supabase
    .from("users")
    .select("id, class_id, role")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`사용자 조회 실패: ${error.message}`);
  if (!target) throw new Error("사용자를 찾을 수 없거나 관리 권한이 없습니다.");
  if (!canManageRole(profile.role, target.role) ||
    (profile.role !== "super_admin" && target.class_id !== profile.class_id)) {
    throw new Error("관리 범위 안의 하위 권한 계정만 변경할 수 있습니다.");
  }
  if (target.class_id !== null) {
    await requireClassAccess(target.class_id, { write: true });
  }
  return target;
}

export async function getClasses() {
  const profile = await requireUserManager();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("classes")
    .select("id, generation, class_number, status")
    .order("generation", { ascending: false })
    .order("class_number", { ascending: true });

  if (error) {
    throw new Error(`반 목록 조회 실패: ${error.message}`);
  }

  return profile.role === "super_admin"
    ? data
    : data.filter((classRow) => classRow.id === profile.class_id);
}
