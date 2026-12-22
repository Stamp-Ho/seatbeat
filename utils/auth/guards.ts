import "server-only";

import { requireAuth } from "@/utils/auth";
import { createClient } from "@/utils/supabase/server";
import type { UserRole } from "@/types/db";

/** Verify both the actor's scope and the class status before a server operation. */
export async function requireClassAccess(
  classId: number,
  options: { roles?: readonly UserRole[]; write?: boolean } = {},
) {
  const { status, profile } = await requireAuth();
  if (status !== "AUTHORIZED" || !profile) {
    throw new Error("로그인이 필요합니다.");
  }
  if (
    !Number.isSafeInteger(classId) || classId < 1 ||
    (options.roles && !options.roles.includes(profile.role)) ||
    (profile.role !== "super_admin" && profile.class_id !== classId)
  ) {
    throw new Error("해당 반에 접근할 권한이 없습니다.");
  }

  const supabase = await createClient();
  const { data: classRow, error } = await supabase
    .from("classes")
    .select("id, generation, class_number, status")
    .eq("id", classId)
    .maybeSingle();
  if (error) throw new Error(`반 조회 실패: ${error.message}`);
  if (!classRow) throw new Error("반을 찾을 수 없습니다.");
  if (options.write && classRow.status !== "ACTIVE") {
    throw new Error("아카이브된 반은 변경할 수 없습니다.");
  }
  return { profile, classRow };
}
