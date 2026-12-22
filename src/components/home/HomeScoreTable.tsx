"use client";

import { useEffect, useState } from "react";
import { listActivityStandards, standardScoreLabel } from "@/lib/firestore/activityStandards";
import { MILEAGE_SCORE_TABLE } from "@/lib/constants/mileageScoreTable";
import { Skeleton } from "@/components/ui/Skeleton";

interface Row {
  group: string;
  label: string;
  score: string;
}

/** 홈 화면 점수표 — 관리자 "마일리지 점수표"(activityStandards)를 그대로 보여준다.
 *  불러오지 못하면 코드에 둔 기본 점수표로 대신한다. */
export function HomeScoreTable() {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    listActivityStandards()
      .then((list) => {
        if (cancelled) return;
        // 비어 있으면 기본 점수표로 — 관리자가 모두 숨긴 경우는 빈 표 그대로 둔다.
        setRows(
          list.length > 0
            ? list
                .filter((s) => !s.hidden)
                .map((s) => ({ group: s.category, label: s.activityName, score: standardScoreLabel(s) }))
            : MILEAGE_SCORE_TABLE
        );
      })
      .catch(() => !cancelled && setRows(MILEAGE_SCORE_TABLE));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <table className="w-full text-left text-xs sm:text-sm" aria-busy={rows === null}>
      <thead>
        <tr className="border-b border-border bg-surface text-muted">
          <th className="px-5 py-3.5 font-semibold">구분</th>
          <th className="px-5 py-3.5 font-semibold">세부 활동</th>
          <th className="px-5 py-3.5 text-right font-semibold">마일리지</th>
        </tr>
      </thead>
      <tbody>
        {rows === null ? (
          // 표 모양 그대로 빈 줄을 먼저 보여준다 (구분 / 세부 활동 / 마일리지 자리).
          Array.from({ length: 8 }, (_, i) => (
            <tr key={i} aria-hidden className="border-b border-border/70 last:border-0">
              <td className="px-5 py-3">
                <Skeleton className="h-3.5 w-16" />
              </td>
              <td className="px-5 py-3">
                <Skeleton className={i % 3 === 0 ? "h-3.5 w-2/3" : i % 3 === 1 ? "h-3.5 w-1/2" : "h-3.5 w-3/5"} />
              </td>
              <td className="px-5 py-3">
                <Skeleton className="ml-auto h-3.5 w-10" />
              </td>
            </tr>
          ))
        ) : (
          rows.map((row, i) => (
            <tr key={i} className="border-b border-border/70 last:border-0">
              <td className="whitespace-nowrap px-5 py-2.5 font-semibold text-muted">{row.group}</td>
              <td className="px-5 py-2.5">{row.label}</td>
              <td className="whitespace-nowrap px-5 py-2.5 text-right font-bold text-foreground">{row.score}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
