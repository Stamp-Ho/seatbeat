import { redirect } from "next/navigation";
import { requireAuth } from "@/utils/auth";

export const instant = false;

export default async function ClassManagementPage() {
  const { status, profile } = await requireAuth();
  if (status === "UNAUTHENTICATED") redirect("/");
  if (status !== "AUTHORIZED" || profile?.role !== "super_admin") {
    return <div className="p-8 text-center text-red-600">권한이 없습니다.</div>;
  }

  redirect("/admin?manageClasses=1");
}
