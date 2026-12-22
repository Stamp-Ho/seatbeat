import LoginModal from "@/app/(auth)/LoginModal";

import SeatsMain from "./SeatsMain";
import { requireAuth } from "@/utils/auth";
import { createClient } from "@/utils/supabase/server";
import { formatClassLabel } from "@/types/db";
import Link from "next/link";

export const instant = false;

export default async function SeatAuctionPage({ searchParams }: {
  searchParams: Promise<{ classId?: string | string[] }>;
}) {
  const { status, profile } = await requireAuth();

  if (status === 'UNAUTHENTICATED') return <LoginModal />;
  if (status === 'FORBIDDEN') return <div className="text-center text-red-500">권한이 없습니다.</div>;
  const supabase = await createClient();
  const { data: classes, error } = await supabase.from("classes")
    .select("id, generation, class_number, status")
    .order("status").order("generation", { ascending: false }).order("class_number");
  if (error) throw new Error(`반 조회 실패: ${error.message}`);
  const { classId: requested } = await searchParams;
  const classId = requested === undefined ? classes[0]?.id : Number(requested);
  const selectedClass = classes.find((row) => row.id === classId);
  if (requested !== undefined && (!Number.isSafeInteger(classId) || !selectedClass)) {
    return <p className="p-8 text-center text-red-600">선택한 반에 접근할 수 없습니다.</p>;
  }
  if (!selectedClass) return <p className="p-8 text-center">먼저 관리 화면에서 반을 생성해 주세요.</p>;
  return <>
    {profile.role === "super_admin" && <nav aria-label="자리 배정 대상 반" className="flex flex-wrap gap-3 bg-slate-50 px-6 pt-6">
      {classes.map((row) => <Link key={row.id} href={`/seats?classId=${row.id}`} prefetch={false}
        aria-current={row.id === classId ? "page" : undefined}
        className={`rounded-lg px-3 py-2 text-sm ${row.id === classId ? "bg-indigo-600 text-white" : "bg-white text-slate-700"}`}>
        {formatClassLabel(row)}{row.status === "ARCHIVED" ? " · 아카이브" : ""}
      </Link>)}
    </nav>}
    {selectedClass.status === "ARCHIVED" && <p className="bg-slate-50 px-6 pt-4 text-sm text-slate-600">아카이브된 반입니다. 기존 기록만 조회할 수 있습니다.</p>}
    <SeatsMain key={selectedClass.id} classId={selectedClass.id} archived={selectedClass.status === "ARCHIVED"}
      profile={{id: profile.id, name: profile.username, role: profile.role}} />
  </>;
}
