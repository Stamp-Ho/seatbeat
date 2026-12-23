"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Ban,
  CheckCircle2,
  Check,
  KeyRound,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  getAllUsers,
  resetUserPassword,
  updateMattermostUsername,
  updateUserStatus,
} from "./actions";
import BulkRegisterForm from "./BulkRegisterForm";
import ConfirmModal from "@/components/ConfirmModal";
import ManagementDialog from "@/components/ManagementDialog";
import RoleBadge from "@/components/RoleBadge";
import { canManageRole, roleDisplayOrder, roleLabels } from "@/utils/roles";
import type { ClassRow, UserRole } from "@/types/db";

type Profile = {
  id: number;
  class_id: number | null;
  username: string;
  role: UserRole;
  status: "ACTIVE" | "INACTIVE";
  mattermost_username: string | null;
};
type ManagedRole = Exclude<UserRole, "super_admin">;

export default function UserManagementTable({
  classes,
  actorRole,
  selectedClassId,
}: {
  classes: Pick<ClassRow, "id" | "generation" | "class_number" | "status">[];
  actorRole: UserRole;
  actorClassId: number | null;
  selectedClassId: number | null;
}) {
  const [users, setUsers] = useState<Profile[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [register, setRegister] = useState(false);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [editingMattermostId, setEditingMattermostId] = useState<number | null>(
    null,
  );
  const [mattermostDraft, setMattermostDraft] = useState("");
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    getAllUsers(selectedClassId)
      .then((data) => {
        if (active) setUsers(data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "조회 실패");
      });
    return () => {
      active = false;
    };
  }, [selectedClassId]);
  const perform = (
    work: () => Promise<unknown>,
    userId: number | null = null,
  ) => {
    setError("");
    setBusyUserId(userId);
    startTransition(async () => {
      try {
        await work();
        setUsers(await getAllUsers(selectedClassId));
      } catch (err) {
        setError(err instanceof Error ? err.message : "처리 실패");
      } finally {
        setBusyUserId(null);
      }
    });
  };
  const selected = classes.find((c) => c.id === selectedClassId);
  const assignable = (Object.keys(roleLabels) as UserRole[]).filter((role) =>
    canManageRole(actorRole, role),
  );
  const classById = new Map(classes.map((row) => [row.id, row]));
  const visibleUsers = users
    .filter((user) =>
      user.username.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => {
      const adminPriority =
        Number(b.role === "super_admin") - Number(a.role === "super_admin");
      if (adminPriority !== 0) return adminPriority;
      const left = a.class_id === null ? undefined : classById.get(a.class_id);
      const right = b.class_id === null ? undefined : classById.get(b.class_id);
      return (
        (left?.generation ?? Number.MAX_SAFE_INTEGER) -
          (right?.generation ?? Number.MAX_SAFE_INTEGER) ||
        (left?.class_number ?? Number.MAX_SAFE_INTEGER) -
          (right?.class_number ?? Number.MAX_SAFE_INTEGER) ||
        roleDisplayOrder[a.role] - roleDisplayOrder[b.role] ||
        a.username.localeCompare(b.username, "ko")
      );
    });
  const columns = ["기수", "반", "이름", "Role", "Mattermost", "상태", "관리"];
  return (
    <section className="flex h-[80dvh] min-h-[min(420px,calc(100dvh-2rem))] max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="shrink-0 space-y-4 border-b border-slate-100 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-800 sm:text-lg">
            <Users className="h-5 w-5 text-indigo-600" />
            회원 목록 / 권한 관리{" "}
            <span className="text-sm font-medium text-slate-400">
              {users.length}명
            </span>
          </h2>
          <button
            type="button"
            aria-label="회원 목록 새로고침"
            disabled={pending}
            onClick={() => perform(async () => {})}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <RotateCcw
              className={`h-4 w-4 ${pending && busyUserId === null ? "animate-spin" : ""}`}
            />
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              aria-label="회원 이름 검색"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="이름으로 검색..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="button"
            disabled={pending || selected?.status !== "ACTIVE"}
            onClick={() => setRegister(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <UserPlus className="h-4 w-4" />
            회원 일괄 등록
          </button>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700"
          >
            {error}
          </p>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
        <table className="w-full min-w-[692px] table-fixed text-left text-xs [&_tr>th:first-child]:pl-4 [&_tr>td:first-child]:pl-4">
          <colgroup>
            <col className="w-14" /><col className="w-10" /><col className="w-20" />
            <col className="w-[92px]" /><col className="w-[220px]" />
            <col className="w-[60px]" /><col className="w-36" />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-500">
            <tr className="border-b border-slate-200">
              {columns.map((name) => (
                <th
                  key={name}
                  className={`px-1 py-3 font-semibold ${name === "관리" ? "text-right" : ""}`}
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleUsers.map((user) => {
              const userClass = classes.find((c) => c.id === user.class_id);
              const editable =
                !pending &&
                canManageRole(actorRole, user.role) &&
                userClass?.status === "ACTIVE";
              const updateStatus = () =>
                perform(
                  () =>
                    updateUserStatus(
                      user.id,
                      user.role as ManagedRole,
                      user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
                    ),
                  user.id,
                );
              return (
                <tr key={user.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-1 py-3 text-slate-500">
                    {userClass ? `${userClass.generation}기` : "—"}
                  </td>
                  <td className="whitespace-nowrap px-1 py-3 text-slate-500">
                    {userClass ? `${userClass.class_number}반` : "—"}
                  </td>
                  <td title={user.username} className="truncate px-1 py-3 font-semibold text-slate-900">
                    {user.username}
                  </td>
                  <td className="px-1 py-3">
                    {editingUserId === user.id ? (
                      <select
                        autoFocus
                        aria-label={`${user.username} Role 변경`}
                        value={user.role}
                        disabled={pending}
                        onChange={(event) => {
                          const role = event.target.value as ManagedRole;
                          perform(async () => {
                            await updateUserStatus(user.id, role, user.status);
                            setEditingUserId(null);
                          }, user.id);
                        }}
                        className="w-full rounded-lg border border-indigo-300 bg-white px-1 py-1.5 text-[11px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {assignable.map((role) => (
                          <option key={role} value={role}>
                            {roleLabels[role]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <RoleBadge role={user.role} compact />
                    )}
                  </td>
                  <td className="px-2 py-3">
                    {editingMattermostId === user.id ? (
                      <form className="flex h-8 w-full min-w-0 items-center gap-1" onSubmit={(event) => {
                        event.preventDefault();
                        perform(async () => {
                          await updateMattermostUsername(user.id, mattermostDraft);
                          setEditingMattermostId(null);
                        }, user.id);
                      }}>
                        <input autoFocus aria-label={`${user.username} Mattermost 사용자명`}
                          value={mattermostDraft} onChange={(event) => setMattermostDraft(event.target.value)}
                          onKeyDown={(event) => { if (event.key === "Escape" && !pending) setEditingMattermostId(null); }}
                          maxLength={23} disabled={pending} placeholder="@username"
                          className="h-7 min-w-0 flex-1 rounded-md border border-indigo-300 px-2 font-mono text-xs outline-none focus:ring-1 focus:ring-indigo-400" />
                        <button type="submit" disabled={pending} aria-label="Mattermost 사용자명 저장" title="저장 (Enter)"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-emerald-600 hover:bg-emerald-50 disabled:opacity-40">
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" disabled={pending} aria-label="Mattermost 수정 취소" title="취소 (Esc)"
                          onClick={() => setEditingMattermostId(null)}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 disabled:opacity-40">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex h-8 w-full min-w-0 items-center gap-1">
                        <span title={user.mattermost_username ?? "미등록"}
                          className={`min-w-0 flex-1 truncate font-mono text-xs ${user.mattermost_username ? "text-indigo-700" : "text-slate-400"}`}>
                          {user.mattermost_username ? `@${user.mattermost_username.replace(/^@/, "")}` : "미등록"}
                        </span>
                        <button type="button" disabled={!editable} aria-label={`${user.username} Mattermost 사용자명 수정`} title="사용자명 수정"
                          onClick={() => { setEditingMattermostId(user.id); setMattermostDraft(user.mattermost_username ?? ""); }}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-30">
                          <Pencil className="h-3 w-3" />
                        </button>
                        <span aria-hidden="true" className="h-6 w-6 shrink-0" />
                      </div>
                    )}
                  </td>
                  <td className="px-1 py-3">
                    <span
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1 py-1 text-[11px] font-medium ${user.status === "ACTIVE" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}
                    >
                      {user.status === "ACTIVE" ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <Ban className="h-3 w-3" />
                      )}
                      {user.status === "ACTIVE" ? "정상" : "중퇴"}
                    </span>
                  </td>
                  <td className="px-1 py-3">
                    <div className="flex h-8 items-center justify-end gap-0.5">
                      {pending && busyUserId === user.id ? (
                        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={!editable}
                            onClick={() =>
                              setEditingUserId(
                                editingUserId === user.id ? null : user.id,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-1.5 text-[11px] font-medium text-slate-600 hover:border-indigo-200 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            {editingUserId === user.id ? (
                              <X className="h-3 w-3" />
                            ) : (
                              <Pencil className="h-3 w-3" />
                            )}
                            {editingUserId === user.id ? "취소" : "변경"}
                          </button>
                          <button
                            type="button"
                            aria-label={`${user.username} 비밀번호 초기화`}
                            title="비밀번호 초기화"
                            disabled={!editable}
                            onClick={() => setResetTarget(user)}
                            className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!editable}
                            onClick={updateStatus}
                            className={`whitespace-nowrap rounded-lg border px-1 py-1.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-30 ${user.status === "ACTIVE" ? "border-rose-200 bg-white text-rose-600 hover:bg-rose-50" : "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"}`}
                          >
                            {user.status === "ACTIVE" ? "중퇴" : "중퇴 해제"}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!visibleUsers.length && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="py-16 text-center text-sm text-slate-400"
                >
                  검색 결과 또는 등록된 회원이 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {register && selected && (
        <ManagementDialog
          title="회원 일괄 등록"
          onClose={() => setRegister(false)}
        >
          <BulkRegisterForm
            classes={[selected]}
            actorRole={actorRole}
            actorClassId={selected.id}
            onRegisterSuccess={() => perform(async () => {})}
          />
        </ManagementDialog>
      )}
      {resetTarget && (
        <ConfirmModal
          message={`${resetTarget.username}님의 비밀번호를 초기화할까요?`}
          onCancel={() => setResetTarget(null)}
          onConfirm={() => {
            const target = resetTarget;
            setResetTarget(null);
            perform(() => resetUserPassword(target.id), target.id);
          }}
        />
      )}
    </section>
  );
}
