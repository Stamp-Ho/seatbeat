import Link from "next/link";
import { redirect } from "next/navigation";
import ClassManagement from "./ClassManagement";
import { requireAuth } from "@/utils/auth";
import { createClient } from "@/utils/supabase/server";

export const instant = false;

export default async function ClassManagementPage() {
  const { status, profile } = await requireAuth();
  if (status === "UNAUTHENTICATED") redirect("/login");
  if (status !== "AUTHORIZED" || profile?.role !== "super_admin") {
    return <div className="p-8 text-center text-red-600">권한이 없습니다.</div>;
  }

  const supabase = await createClient();
  const { data: classes, error } = await supabase
    .from("classes")
    .select("id, generation, class_number, code, description, status")
    .order("generation", { ascending: false })
    .order("class_number", { ascending: true });

  if (error) {
    throw new Error(`반 목록을 불러오지 못했습니다: ${error.message}`);
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="mx-auto max-w-5xl space-y-8">
        <header>
          <Link
            href="/admin"
            className="mb-2 inline-flex text-xs text-slate-500 hover:text-slate-800"
          >
            ← 관리자 페이지
          </Link>
          <h1 className="text-2xl font-bold text-slate-800">반 관리</h1>
          <p className="mt-1 text-sm text-slate-500">
            반을 만들거나 운영이 끝난 반을 아카이빙합니다.
          </p>
        </header>
        <ClassManagement classes={classes ?? []} />
      </div>
    </main>
  );
}
