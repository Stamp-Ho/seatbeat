import { GraduationCap, Music2, ShieldCheck, UserRound, Users } from "lucide-react";
import type { UserRole } from "@/types/db";
import { roleLabels } from "@/utils/roles";

const styles = {
  super_admin: { icon: ShieldCheck, color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  teacher: { icon: GraduationCap, color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  class_admin: { icon: Users, color: "bg-amber-50 text-amber-700 border-amber-200" },
  song_admin: { icon: Music2, color: "bg-purple-50 text-purple-700 border-purple-200" },
  user: { icon: UserRound, color: "bg-slate-100 text-slate-600 border-slate-200" },
};

export default function RoleBadge({ role, compact = false }: { role: UserRole; compact?: boolean }) {
  const { icon: Icon, color } = styles[role];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border py-1 font-semibold ${compact ? "gap-1 px-1.5 text-[11px]" : "gap-1.5 px-2 text-xs"} ${color}`}>
    <Icon aria-hidden="true" className={compact ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0"} />{roleLabels[role]}
  </span>;
}
