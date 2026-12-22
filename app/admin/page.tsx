import { redirect } from "next/navigation";
import AdminView from "./AdminView"; // 어드민 화면 컴포넌트
import { requireAuth } from "@/utils/auth";

export const instant = false;

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ classId?: string | string[]; manageClasses?: string }>;
}) {
  const { status, profile } = await requireAuth();

  if (
    status !== "AUTHORIZED" ||
    !profile ||
    !["super_admin", "teacher", "class_admin", "song_admin"].includes(profile.role)
  ) {
    redirect("/?unauthorized=true");
  }

  const query = await searchParams;
  return <AdminView profile={profile} requestedClassId={query.classId} showClassManager={query.manageClasses === "1"} />;
}
