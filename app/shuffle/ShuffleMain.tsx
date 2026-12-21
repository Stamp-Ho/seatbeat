"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Shuffle, Sparkles, Trophy } from "lucide-react";
import { getShuffleData } from "./actions";
import type { UserRole } from "@/types/db";

type ShuffleData = Awaited<ReturnType<typeof getShuffleData>>;
type ShuffleUser = ShuffleData["users"][number];
type DrawResult = { order: number; name: string };

export default function ShuffleMain({ role }: { role: UserRole }) {
  const [classes, setClasses] = useState<ShuffleData["classes"]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [users, setUsers] = useState<ShuffleUser[]>([]);
  const [shuffledList, setShuffledList] = useState<DrawResult[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isShuffling, setIsShuffling] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const applyData = useCallback((data: ShuffleData) => {
    setClasses(data.classes);
    setSelectedClassId(data.classId);
    setUsers(data.users);
    setShuffledList(
      data.users.map((user, index) => ({ order: index + 1, name: user.username })),
    );
    setErrorMessage("");
  }, []);

  useEffect(() => {
    let active = true;
    getShuffleData()
      .then((data) => {
        if (active) {
          applyData(data);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : "추첨 정보를 불러오지 못했습니다.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [applyData]);

  const handleClassChange = async (classId: number) => {
    const previousClassId = selectedClassId;
    setSelectedClassId(classId);
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await getShuffleData(classId);
      applyData(data);
    } catch (error) {
      setSelectedClassId(previousClassId);
      setErrorMessage(
        error instanceof Error ? error.message : "추첨 대상을 불러오지 못했습니다.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleShuffle = () => {
    if (users.length === 0 || isShuffling || isLoading) return;

    setIsShuffling(true);
    let count = 0;
    intervalRef.current = setInterval(() => {
      const shuffled = [...users];
      for (let index = shuffled.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [
          shuffled[swapIndex],
          shuffled[index],
        ];
      }

      setShuffledList(
        shuffled.map((user, index) => ({
          order: index + 1,
          name: user.username,
        })),
      );

      count++;
      if (count >= 20 && intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
        setIsShuffling(false);
      }
    }, 80);
  };

  const selectedClass = classes.find(
    (classRow) => classRow.id === selectedClassId,
  );

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <Link
              href="/"
              className="mb-2 inline-flex items-center gap-2 text-xs text-slate-500 transition-colors hover:text-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> 메인 대시보드로
            </Link>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800">
              <Shuffle className="h-7 w-7 text-emerald-600" />
              순서 무작위 추첨
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {selectedClass
                ? `${selectedClass.generation}기 ${selectedClass.class_number}반`
                : "추첨 대상을 선택해 주세요"}
              {" · "}
              활성 학생 {users.length}명
            </p>
          </div>
          {role === "super_admin" && (
            <label className="text-sm text-slate-600">
              추첨 반
              <select
                value={selectedClassId ?? ""}
                onChange={(event) =>
                  void handleClassChange(Number(event.target.value))
                }
                disabled={isLoading || isShuffling || classes.length === 0}
                className="ml-2 rounded-lg border border-slate-200 bg-white p-2"
              >
                {classes.map((classRow) => (
                  <option key={classRow.id} value={classRow.id}>
                    {classRow.generation}기 {classRow.class_number}반
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="relative flex flex-col items-center justify-between gap-6 overflow-hidden rounded-3xl bg-linear-to-br from-emerald-500/80 to-teal-600 p-8 text-white shadow-xl md:flex-row">
          <div className="z-10 space-y-2 text-center md:text-left">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Ready to Shuffle
            </span>
            <h2 className="text-2xl font-extrabold md:text-3xl">
              순서를 뽑아 봅시다
            </h2>
            <p className="text-xs text-emerald-100">
              현재 반의 활성 학생만 추첨 대상에 포함됩니다.
            </p>
          </div>

          <button
            onClick={handleShuffle}
            disabled={isShuffling || isLoading || users.length === 0}
            className="z-10 flex items-center gap-3 rounded-2xl bg-amber-400 px-8 py-4 text-base font-extrabold text-slate-900 shadow-lg transition-all hover:bg-amber-300 disabled:opacity-50"
          >
            <Shuffle className={`h-6 w-6 ${isShuffling ? "animate-spin" : ""}`} />
            {isLoading ? "불러오는 중..." : isShuffling ? "섞는 중..." : "순서 섞기"}
          </button>
        </div>

        {errorMessage && (
          <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
            {errorMessage}
          </p>
        )}

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
              <Trophy className="h-5 w-5 text-amber-500" />
              추첨 순서 ({shuffledList.length}명)
            </h3>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          </div>

          {shuffledList.length > 0 ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
              {shuffledList.map((item) => (
                <div
                  key={`${item.order}-${item.name}`}
                  className={`flex items-center gap-3 rounded-xl border p-2 transition-all sm:p-3 ${
                    !isShuffling && item.order === 1
                      ? "border-amber-200 bg-amber-50/60 shadow-sm"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                    {item.order}
                  </span>
                  <span className="truncate text-sm font-bold text-slate-800">
                    {item.name}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-slate-400">
              {isLoading ? "학생 목록을 불러오는 중입니다." : "추첨할 학생이 없습니다."}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
