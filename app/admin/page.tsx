import { redirect } from "next/navigation";
import AdminView from "./AdminView"; // 어드민 화면 컴포넌트
import { requireAuth } from "@/utils/auth";

export const instant = false;

export default async function AdminPage() {
  const { status, profile } = await requireAuth();

  if (
    status !== "AUTHORIZED" ||
    !profile ||
    !["super_admin", "teacher"].includes(profile.role)
  ) {
    redirect("/?unauthorized=true");
  }

  return <AdminView profile={profile} />;
}
