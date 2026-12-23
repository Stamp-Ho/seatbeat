import type { UserRole } from "@/types/db";

export const roleRank: Record<UserRole, number> = {
  super_admin: 4,
  teacher: 3,
  class_admin: 2,
  song_admin: 2,
  user: 1,
};
export const roleLabels: Record<UserRole, string> = {
  super_admin: "관리자",
  teacher: "교사",
  class_admin: "반장",
  song_admin: "노래 부장",
  user: "일반 학생",
};
export const roleDisplayOrder: Record<UserRole, number> = {
  super_admin: 0,
  teacher: 1,
  class_admin: 2,
  song_admin: 3,
  user: 4,
};
export function canManageRole(actor: UserRole, target: UserRole) {
  return (
    Object.hasOwn(roleRank, actor) &&
    Object.hasOwn(roleRank, target) &&
    roleRank[actor] > roleRank[target]
  );
}
export function canViewGuide(role: UserRole) {
  return role === "super_admin" || role === "teacher" || role === "class_admin";
}
