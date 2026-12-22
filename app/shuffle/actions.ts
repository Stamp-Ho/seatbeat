"use server";

import { requireAuth } from "@/utils/auth";
import { createClient } from "@/utils/supabase/server";

export async function getShuffleData(requestedClassId?: number) {
  const { status, profile } = await requireAuth();
  if (status !== "AUTHORIZED" || !profile) {
    throw new Error("로그인이 필요합니다.");
  }

  const supabase = await createClient();
  let classesQuery = supabase
    .from("classes")
    .select("id, generation, class_number")
    .eq("status", "ACTIVE")
    .order("generation", { ascending: false })
    .order("class_number", { ascending: true });
  if (profile.role !== "super_admin") {
    if (profile.class_id === null) throw new Error("소속 반이 지정되지 않았습니다.");
    classesQuery = classesQuery.eq("id", profile.class_id);
  }
  const { data: activeClasses, error: classesError } = await classesQuery;

  if (classesError) {
    throw new Error(`추첨 대상 반 조회 실패: ${classesError.message}`);
  }

  const availableClasses =
    profile.role === "super_admin"
      ? activeClasses
      : activeClasses.filter((classRow) => classRow.id === profile.class_id);

  let classId: number | null;
  if (profile.role === "super_admin") {
    classId = requestedClassId ?? availableClasses[0]?.id ?? null;
    if (
      classId !== null &&
      (!Number.isSafeInteger(classId) ||
        !availableClasses.some((classRow) => classRow.id === classId))
    ) {
      throw new Error("추첨 대상 반을 선택할 권한이 없습니다.");
    }
  } else {
    if (
      profile.class_id === null ||
      !availableClasses.some((classRow) => classRow.id === profile.class_id)
    ) {
      throw new Error("활성 상태의 소속 반이 지정되지 않았습니다.");
    }
    if (
      requestedClassId !== undefined &&
      requestedClassId !== profile.class_id
    ) {
      throw new Error("본인 소속 반만 추첨할 수 있습니다.");
    }
    classId = profile.class_id;
  }

  if (classId === null) {
    return { classes: availableClasses, classId: null, users: [] };
  }

  const { data: users, error: usersError } = await supabase
    .from("users")
    .select("id, username")
    .eq("class_id", classId)
    .eq("status", "ACTIVE")
    .in("role", ["class_admin", "song_admin", "user"])
    .order("username", { ascending: true });

  if (usersError) {
    throw new Error(`추첨 대상 학생 조회 실패: ${usersError.message}`);
  }

  return { classes: availableClasses, classId, users };
}

export async function getTargetUsers(requestedClassId?: number) {
  const { users } = await getShuffleData(requestedClassId);
  return users.map((user) => ({
    id: user.id,
    name: user.username,
    role: "user" as const,
  }));
}
