"use client";

import { Trash2 } from "lucide-react";
import { deleteDashboardLink } from "@/app/admin/links/actions";

export default function DeleteLinkButton({ linkId, disabled = false }: { linkId: number; disabled?: boolean }) {
  const handleDeleteLink = async () => {
    if (!confirm("정말로 이 링크를 삭제하시겠습니까?")) {
      return;
    }

    try {
      await deleteDashboardLink(linkId);
      alert("링크가 삭제되었습니다.");
    } catch (error) {
      alert(
        `링크 삭제 실패: ${
          error instanceof Error ? error.message : "알 수 없는 오류"
        }`,
      );
    }
  };
  return (
    <button type="button" disabled={disabled} aria-label="링크 삭제"
      className="rounded p-1 text-slate-400 hover:text-red-500 disabled:opacity-40"
      onClick={(e) => {
        e.preventDefault();
        void handleDeleteLink();
      }}
    ><Trash2 size={16} /></button>
  );
}
