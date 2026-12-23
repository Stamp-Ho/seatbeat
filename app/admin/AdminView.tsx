import Link from "next/link";
import NoticeRegisterForm from "./NoticeRegisterForm";
import UserManagementTable from "./users/UserManagementTable";
import { createClient } from "@/utils/supabase/server";
import DashboardLinkList from "./links/DashboardLinkList";
import type { UserProfile } from "@/utils/auth";
import { formatClassLabel } from "@/types/db";
import ClassManagementButton from "./classes/ClassManagementButton";

export default async function AdminView({
  profile,
  requestedClassId,
  showClassManager = false,
}: {
  profile: UserProfile;
  requestedClassId?: string | string[];
  showClassManager?: boolean;
}) {
  const supabase = await createClient();
  const { data: classes, error } = await supabase
    .from("classes")
    .select("id, generation, class_number, code, description, status")
    .order("status")
    .order("generation", { ascending: false })
    .order("class_number");
  if (error) throw new Error(`반 조회 실패: ${error.message}`);
  const isSuper = profile.role === "super_admin";
  const classId = isSuper
    ? requestedClassId === undefined || requestedClassId === "all"
      ? null
      : Number(requestedClassId)
    : profile.class_id;
  const selectedClass = classes.find((row) => row.id === classId);
  if (
    (classId !== null && (!Number.isSafeInteger(classId) || !selectedClass)) ||
    (!isSuper &&
      requestedClassId !== undefined &&
      Number(requestedClassId) !== profile.class_id)
  ) {
    return <p className="p-8 text-red-600">선택한 반에 접근할 수 없습니다.</p>;
  }
  let query = supabase
    .from("dashboard_links")
    .select("id,class_id,title,url,description,display_order")
    .order("display_order").order("id");
  if (classId !== null)
    query = query.or(`class_id.is.null,class_id.eq.${classId}`);
  const { data: links, error: linksError } = await query;
  if (linksError) throw new Error(`링크 조회 실패: ${linksError.message}`);
  const label = (id: number | null) => {
    const row = classes.find((c) => c.id === id);
    return row
      ? formatClassLabel(row)
      : id === null
        ? "전체 공통"
        : "소속 반 없음";
  };
  const canWrite = selectedClass?.status === "ACTIVE";
  const canManageLinks = ["super_admin", "teacher"].includes(profile.role);
  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="text-sm text-slate-600">
            ← 메인으로 돌아가기
          </Link>
          <h1 className="text-xl font-bold">어드민 관리 센터</h1>
          {isSuper && (
            <ClassManagementButton
              classes={classes}
              initiallyOpen={showClassManager}
            />
          )}
        </header>
        <nav
          aria-label="관리 대상 기수와 반"
          className="flex flex-wrap gap-2 rounded-2xl bg-white p-4 border border-slate-200"
        >
          {isSuper ? (
            [
              { id: null, text: "전체" },
              ...classes.map((row) => ({
                id: row.id,
                text: `${formatClassLabel(row)}${row.status === "ARCHIVED" ? " · 아카이브" : ""}`,
              })),
            ].map((tab) => (
              <Link
                key={tab.id ?? "all"}
                href={`/admin?classId=${tab.id ?? "all"}`}
                prefetch={false}
                aria-current={classId === tab.id ? "page" : undefined}
                className={`rounded-xl px-4 py-2 text-sm ${classId === tab.id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700"}`}
              >
                {tab.text}
              </Link>
            ))
          ) : (
            <span className="rounded-xl bg-indigo-600 px-4 py-2 text-white">
              {label(classId)}
            </span>
          )}
        </nav>
        {classId === null && (
          <p className="text-sm text-slate-600">
            전체 조회 중입니다. 링크/공지는 모든 반에 공통으로 추가됩니다. 회원
            등록은 반을 선택한 뒤 이용하세요.
          </p>
        )}
        {selectedClass?.status === "ARCHIVED" && (
          <p className="text-sm text-slate-600">
            아카이브된 반은 조회만 가능합니다.
          </p>
        )}
        <div
          className={
            canManageLinks
              ? "grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(200px,1fr)]"
              : "space-y-6"
          }
        >
          <div className="min-w-0">
            <UserManagementTable
              key={classId ?? "all"}
              classes={classes}
              actorRole={profile.role}
              actorClassId={profile.class_id}
              selectedClassId={classId}
            />
          </div>
          {canManageLinks && (
            <div className="min-w-0">
              <NoticeRegisterForm
                key={classId ?? "all"}
                classId={classId}
                classLabel={classId === null ? "전체 반 공통" : label(classId)}
                disabled={classId !== null && !canWrite}
              />
            </div>
          )}
        </div>
        <h2 className="text-lg font-bold">링크/공지 목록</h2>
        <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-3">
          {[null, ...classes.map((row) => row.id)].map((scopeId) => {
            const scopedLinks = links.filter((item) => item.class_id === scopeId);
            if (!scopedLinks.length) return null;
            return <DashboardLinkList
              key={`${scopeId ?? "common"}:${scopedLinks.map((item) => `${item.id}-${item.display_order}`).join(",")}`}
              links={scopedLinks}
              classId={scopeId}
              label={label(scopeId)}
              canManage={canManageLinks && (scopeId === null ? isSuper : classes.find((row) => row.id === scopeId)?.status === "ACTIVE")}
            />;
          })}
          {!links.length && <p className="text-sm text-slate-500">등록된 링크가 없습니다.</p>}
        </div>
      </div>
    </main>
  );
}
