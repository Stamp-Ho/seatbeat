"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/utils/auth";
import { createClient } from "@/utils/supabase/server";

async function requireLinkManager() {
  const { status, profile } = await requireAuth();
  if (
    status !== "AUTHORIZED" ||
    !profile ||
    !["super_admin", "teacher"].includes(profile.role)
  ) {
    throw new Error("이 작업을 수행할 권한이 없습니다.");
  }
  return profile;
}

export async function createDashboardLink(formData: {
  title: string;
  url: string;
  description: string;
  isFront: boolean;
}) {
  const profile = await requireLinkManager();
  const title = formData.title.trim();
  const description = formData.description.trim();
  let url: URL;

  if (!title || title.length > 120 || typeof formData.isFront !== "boolean") {
    throw new Error("링크 제목 또는 순서 설정이 올바르지 않습니다.");
  }
  try {
    url = new URL(formData.url);
  } catch {
    throw new Error("올바른 링크 URL을 입력해 주세요.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("HTTP 또는 HTTPS 링크만 등록할 수 있습니다.");
  }
  if (description.length > 500) {
    throw new Error("설명은 500자 이내로 입력해 주세요.");
  }

  const supabase = await createClient();
  let existingLinksQuery = supabase
    .from("dashboard_links")
    .select("display_order")
    .order("display_order", { ascending: true });

  const classId = profile.role === "super_admin" ? null : profile.class_id;
  if (profile.role === "super_admin") {
    existingLinksQuery = existingLinksQuery.is("class_id", null);
  } else if (classId !== null) {
    existingLinksQuery = existingLinksQuery.eq("class_id", classId);
  } else {
    throw new Error("담당 반이 지정되지 않았습니다.");
  }

  const { data: existingLinks, error: existingError } =
    await existingLinksQuery;
  if (existingError) {
    throw new Error(`링크 목록 조회 실패: ${existingError.message}`);
  }

  const newDisplayOrder =
    existingLinks.length === 0
      ? 1000
      : formData.isFront
        ? existingLinks[0].display_order - 1
        : existingLinks[existingLinks.length - 1].display_order + 1;

  const { error } = await supabase.from("dashboard_links").insert({
    class_id: classId,
    title,
    url: url.toString(),
    description: description || null,
    display_order: newDisplayOrder,
  });
  if (error) {
    throw new Error(`링크 등록 실패: ${error.message}`);
  }

  revalidatePath("/");
  revalidatePath("/admin");
  return { success: true };
}

export async function deleteDashboardLink(linkId: number) {
  const profile = await requireLinkManager();
  if (!Number.isSafeInteger(linkId) || linkId < 1) {
    throw new Error("올바르지 않은 링크 ID입니다.");
  }

  const supabase = await createClient();
  let query = supabase.from("dashboard_links").delete().eq("id", linkId);
  if (profile.role === "teacher") {
    if (profile.class_id === null) {
      throw new Error("담당 반이 지정되지 않았습니다.");
    }
    query = query.eq("class_id", profile.class_id);
  }

  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    throw new Error(`링크 삭제 실패: ${error.message}`);
  }
  if (!data) {
    throw new Error("링크를 찾을 수 없거나 삭제 권한이 없습니다.");
  }

  revalidatePath("/");
  revalidatePath("/admin");
  return { success: true };
}
