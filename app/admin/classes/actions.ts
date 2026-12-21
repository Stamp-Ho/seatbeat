"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/utils/auth";
import { createClient } from "@/utils/supabase/server";

async function requireSuperAdmin() {
  const { status, profile } = await requireAuth();
  if (status !== "AUTHORIZED" || !profile || profile.role !== "super_admin") {
    throw new Error("최고 관리자만 반을 관리할 수 있습니다.");
  }
}

export async function createClass(input: {
  generation: number;
  classNumber: number;
  code: string;
  description: string;
}) {
  await requireSuperAdmin();
  if (
    !Number.isSafeInteger(input.generation) ||
    input.generation < 1 ||
    !Number.isSafeInteger(input.classNumber) ||
    input.classNumber < 1
  ) {
    throw new Error("기수와 반 번호는 1 이상의 정수여야 합니다.");
  }

  const code = input.code.trim();
  const description = input.description.trim();
  if (code.length > 80 || description.length > 2000) {
    throw new Error("반 코드 또는 설명이 허용 길이를 초과했습니다.");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("classes").insert({
    generation: input.generation,
    class_number: input.classNumber,
    code: code || null,
    description: description || null,
  });

  if (error) {
    throw new Error(`반 생성 실패: ${error.message}`);
  }

  revalidatePath("/admin/classes");
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function archiveClass(classId: number) {
  await requireSuperAdmin();
  if (!Number.isSafeInteger(classId) || classId < 1) {
    throw new Error("올바르지 않은 반 ID입니다.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("classes")
    .update({ status: "ARCHIVED" })
    .eq("id", classId)
    .eq("status", "ACTIVE")
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`반 아카이빙 실패: ${error.message}`);
  }
  if (!data) {
    throw new Error("활성 반을 찾을 수 없습니다.");
  }

  revalidatePath("/admin/classes");
  revalidatePath("/admin");
  revalidatePath("/");
}
