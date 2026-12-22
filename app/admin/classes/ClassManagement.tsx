"use client";

import { FormEvent, useState, useTransition } from "react";
import { archiveClass, createClass } from "./actions";

type ClassRow = {
  id: number;
  generation: number;
  class_number: number;
  code: string | null;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
};

export default function ClassManagement({ classes }: { classes: ClassRow[] }) {
  const [generation, setGeneration] = useState<number | string>(17);
  const [classNumber, setClassNumber] = useState<number | string>(1);
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    startTransition(async () => {
      try {
        await createClass({
          generation: Number(generation),
          classNumber: Number(classNumber),
          code,
          description,
        });
        setGeneration("");
        setClassNumber("");
        setCode("");
        setDescription("");
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : "반 생성에 실패했습니다.",
        );
      }
    });
  };

  const handleArchive = (classRow: ClassRow) => {
    if (
      !window.confirm(
        `${classRow.generation}기 ${classRow.class_number}반을 아카이빙할까요?`,
      )
    ) {
      return;
    }

    setErrorMessage("");
    startTransition(async () => {
      try {
        await archiveClass(classRow.id);
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "반 아카이빙에 실패했습니다.",
        );
      }
    });
  };

  return (
    <div className="space-y-8">
      <form
        onSubmit={handleCreate}
        className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2"
      >
        <label className="text-sm font-medium text-slate-700">
          기수
          <input
            required
            min="17"
            max="20"
            step="1"
            type="number"
            value={generation}
            onChange={(event) => setGeneration(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2"
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          반 번호
          <input
            required
            min="1"
            max="25"
            step="1"
            type="number"
            value={classNumber}
            onChange={(event) => setClassNumber(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2"
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          입장 코드 (선택)
          <input
            maxLength={80}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2"
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          설명 (선택)
          <input
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2"
          />
        </label>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 sm:col-span-2"
        >
          {isPending ? "처리 중..." : "반 생성"}
        </button>
      </form>

      {errorMessage && (
        <p
          role="alert"
          className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700"
        >
          {errorMessage}
        </p>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-5 py-3">반</th>
              <th className="px-5 py-3">입장 코드</th>
              <th className="px-5 py-3">상태</th>
              <th className="px-5 py-3 text-right">작업</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {classes.map((classRow) => (
              <tr key={classRow.id}>
                <td className="px-5 py-4 font-medium text-slate-800">
                  {classRow.generation}기 {classRow.class_number}반
                  {classRow.description && (
                    <span className="mt-1 block text-xs font-normal text-slate-500">
                      {classRow.description}
                    </span>
                  )}
                </td>
                <td className="px-5 py-4 text-slate-600">
                  {classRow.code || "—"}
                </td>
                <td className="px-5 py-4">
                  <span
                    className={
                      classRow.status === "ACTIVE"
                        ? "rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700"
                        : "rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600"
                    }
                  >
                    {classRow.status === "ACTIVE" ? "운영 중" : "아카이브"}
                  </span>
                </td>
                <td className="px-5 py-4 text-right">
                  {classRow.status === "ACTIVE" && (
                    <button
                      type="button"
                      onClick={() => handleArchive(classRow)}
                      disabled={isPending}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-800 disabled:opacity-50"
                    >
                      아카이빙
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {classes.length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="px-5 py-10 text-center text-slate-400"
                >
                  등록된 반이 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
