import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import LoginModal from "@/app/(auth)/LoginModal";
import { logout } from "@/app/(auth)/actions";
import {
  ShieldCogCorner,
  ExternalLink,
  Megaphone,
  LogOut,
  BookOpen,
} from "lucide-react";
import ChangePwButton from "@/components/ChangePwButton";
import { requireAuth } from "@/utils/auth";
import { formatClassLabel } from "@/types/db";
import { MainLinks } from "./links";
import { canViewGuide } from "@/utils/roles";

export const instant = false;

export default async function MainPage() {
  const supabase = await createClient();
  const { status, profile } = await requireAuth();

  if (status === "UNAUTHENTICATED") {
    return <LoginModal />;
  }

  if (status !== "AUTHORIZED" || !profile) {
    return <div className="p-8 text-center text-red-600">권한이 없습니다.</div>;
  }

  let linkQuery = supabase
    .from("dashboard_links")
    .select("id, class_id, title, url, description, display_order")
    .order("display_order", { ascending: true }).order("id");

  if (profile.role !== "super_admin") {
    if (profile.class_id === null) {
      throw new Error("반 소속 정보가 없는 사용자입니다.");
    }
    linkQuery = linkQuery.or(
      `class_id.is.null,class_id.eq.${profile.class_id}`,
    );
  }

  const [linksResult, classesResult] = await Promise.all([
    linkQuery,
    supabase
      .from("classes")
      .select("id, generation, class_number")
      .order("generation", { ascending: false })
      .order("class_number", { ascending: true }),
  ]);
  if (linksResult.error) {
    throw new Error(`링크 목록 조회 실패: ${linksResult.error.message}`);
  }
  if (classesResult.error) {
    throw new Error(`반 목록 조회 실패: ${classesResult.error.message}`);
  }

  const classById = new Map(
    classesResult.data.map((classRow) => [classRow.id, classRow]),
  );
  const userClass =
    profile.class_id === null ? null : classById.get(profile.class_id);
  if (profile.class_id !== null && !userClass) {
    throw new Error("사용자 소속 반을 찾을 수 없습니다.");
  }
  const classLabel = userClass ? formatClassLabel(userClass) : "전체 반 관리";
  const isAdmin = ["super_admin", "teacher", "class_admin", "song_admin"].includes(profile.role);

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="max-w-5xl mx-auto space-y-4 sm:space-y-8">
        {/* 상단 헤더 및 프로필 */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between bg-white p-3 sm:p-6 rounded-2xl shadow-sm border border-slate-100">
          <div className="flex flex-col">
            <h1 className="text-2xl font-bold text-slate-800">
              {profile.role === "super_admin" ? `${classLabel} 대시보드` : `SSAFY ${classLabel} 대시보드`}
            </h1>
            <p className="text-sm text-slate-500 mt-2">
              반갑습니다,{" "}
              <span className="font-semibold text-slate-800">
                {profile.username}
              </span>
              님!
              {isAdmin && (
                <span className="ml-2 text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
                  Admin
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 justify-end">
            {canViewGuide(profile.role) && <Link href="/guide" prefetch={false}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100">
              <BookOpen className="h-4 w-4" />사용 가이드
            </Link>}
            {/* 어드민일 때만 표시되는 버튼 */}
            {isAdmin && (
              <Link
                href="/admin"
                prefetch={false}
                className="flex items-center gap-2 px-4 py-3 bg-slate-900 text-white text-sm font-medium rounded-xl hover:bg-slate-800 transition-colors"
              >
                <ShieldCogCorner className="w-4 h-4" />
              </Link>
            )}
            <ChangePwButton />
            <form action={logout}>
              <button
                type="submit"
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors"
                title="로그아웃"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </form>
          </div>
        </header>

        {/* 메인 서비스 카드 버튼들 */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {MainLinks.map(
            ({
              badge,
              title,
              description,
              url,
              icon: Icon,
              bgColor,
              desColor
            }) => (
              <Link
                key={title}
                href={url}
                prefetch={false}
                className={`group bg-linear-to-br ${bgColor} text-white p-6 rounded-2xl shadow-md hover:shadow-lg transition-all`}
              >
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-xs font-semibold bg-white/20 px-2.5 py-1 rounded-full uppercase">
                      {badge}
                    </span>
                    <h2 className="text-2xl font-bold mt-3">{url === "/song" && userClass ? `${userClass.class_number}반의 노래방` : title}</h2>
                    <p className={`${desColor} text-sm mt-1`}>{description}</p>
                  </div>
                  <Icon className="w-10 h-10 text-white/90 group-hover:scale-110 transition-transform" />
                </div>
              </Link>
            )
          )}
        </section>

        {/* 공지사항 목록 */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-indigo-500" /> 주요 링크
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {linksResult.data.length > 0 ? (
              linksResult.data.map((item) => {
                const linkedClass =
                  item.class_id === null ? null : classById.get(item.class_id);
                return (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-indigo-400 hover:shadow-md transition-all flex flex-col justify-between relative"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-slate-800">
                        {item.title}
                      </h3>
                      <ExternalLink className="w-4 h-4 text-slate-400" />
                    </div>
                    {profile.role === "super_admin" && item.class_id !== null && (
                      <p className="text-xs text-indigo-600 mt-2">
                        {linkedClass
                          ? formatClassLabel(linkedClass)
                          : "보관된 반"}
                      </p>
                    )}
                    {item.description && (
                      <div className="flex flex-row justify-between items-start">
                        <p className="text-xs text-slate-500 mt-2">
                          {item.description}
                        </p>
                      </div>
                    )}
                  </a>
                );
              })
            ) : (
              <div className="col-span-full bg-white p-8 rounded-2xl border border-dashed border-slate-200 text-center text-slate-400 text-sm">
                등록된 링크가 없습니다.
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
