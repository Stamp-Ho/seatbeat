import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, BookOpen } from "lucide-react";
import { requireAuth } from "@/utils/auth";
import { canViewGuide, roleLabels } from "@/utils/roles";
import RoleBadge from "@/components/RoleBadge";
import type { UserRole } from "@/types/db";
import { guideSections, type GuideBlock } from "./content";
import GuideSections from "./GuideSections";

export const instant = false;
export const metadata = { title: "관리자 사용 가이드 | Seatbeat" };

function GuideContent({ block }: { block: GuideBlock }) {
  switch (block.kind) {
    case "text": return <p className="text-sm leading-7 text-slate-600">{block.text}</p>;
    case "note": return <aside className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-900">{block.text}</aside>;
    case "code": return <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-sm text-slate-100"><code>{block.text}</code></pre>;
    case "steps": return <ol className="list-decimal space-y-3 pl-5 text-sm leading-7 text-slate-600">{block.items.map((item) => <li key={item} className="pl-1">{item}</li>)}</ol>;
    case "list": return <ul className="list-disc space-y-2 pl-5 text-sm leading-7 text-slate-600">{block.items.map((item) => <li key={item} className="pl-1">{item}</li>)}</ul>;
    case "table": return <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[520px] text-left text-sm">
      <thead className="bg-slate-50 text-slate-700"><tr>{block.headers.map((name) => <th key={name} className="px-4 py-3 font-semibold">{name}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{block.rows.map((row) => <tr key={row[0]}>{row.map((cell, index) => <td key={index} className="px-4 py-3 align-top leading-6 text-slate-600">
        {block.headers[0] === "Role" && index === 1 && Object.hasOwn(roleLabels, row[0]) ? <RoleBadge role={row[0] as UserRole} /> : cell}
      </td>)}</tr>)}</tbody>
    </table></div>;
  }
}

export default async function GuidePage() {
  const { status, profile } = await requireAuth();
  if (status !== "AUTHORIZED" || !profile || !canViewGuide(profile.role)) redirect("/?unauthorized=true");
  return <main className="min-h-screen bg-slate-50 p-4 sm:p-6 md:p-10">
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />대시보드로</Link>
        <div><h1 className="flex items-center gap-3 text-2xl font-bold text-slate-900"><BookOpen className="h-7 w-7 text-indigo-600" />관리자 사용 가이드</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">최고 관리자·교사·반장을 위한 운영 안내입니다. 항목 제목을 눌러 필요한 내용만 펼쳐보세요. 처음 맡았다면 1번부터 시작하면 됩니다.</p></div>
        <div className="flex flex-wrap gap-2">{[{ href: "/admin", label: "관리 화면" }, { href: "/seats", label: "자리 배정 경매" }, { href: "/shuffle", label: "순서 추첨" }].map((item) =>
          <Link key={item.href} href={item.href} prefetch={false} className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">{item.label}</Link>)}</div>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="사용 가이드 목차" className="rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-6">
          <h2 className="mb-3 text-sm font-bold text-slate-800">목차</h2>
          <ol className="flex flex-wrap gap-1 lg:flex-col">{guideSections.map((section) => <li key={section.id}><a href={`#${section.id}`} className="block rounded-lg px-2 py-2 text-xs leading-5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700">{section.title}</a></li>)}</ol>
        </nav>
        <GuideSections>{guideSections.map((section) => <details key={section.id} id={section.id} open={section.id === "start"} className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white open:shadow-sm">
          <summary className="cursor-pointer rounded-2xl p-5 text-base font-bold text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-500 sm:px-6">{section.title}</summary>
          <div className="space-y-4 border-t border-slate-100 px-5 py-5 sm:px-6">
            {section.blocks.map((block, index) => <GuideContent key={index} block={block} />)}
          </div>
        </details>)}</GuideSections>
      </div>
    </div>
  </main>;
}
