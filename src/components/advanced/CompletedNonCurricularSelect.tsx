"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Select } from "@/components/ui/Input";
import { Skeleton, SkeletonRegion } from "@/components/ui/Skeleton";
import {
  getProgramsByIds,
  listMyProgramApplications,
  listPublishedNonCurricularPrograms,
  sessionEnded,
} from "@/lib/firestore/programs";

/** 신청서에 담기는 비교과 선택값 — 직접 입력은 받지 않고, 프로그램 게시판의 비교과 인정 프로그램만 고른다. */
export interface NonCurricularPick {
  /** 본인 참여 기록(programApplications) ID — 참여 예정이면 "" */
  applicationId: string;
  programId: string;
  programName: string;
  /** 참여 연월 "YYYY-MM" (회차 진행 종료일 기준) — 참여 예정이면 "" */
  yearMonth: string;
}

export const EMPTY_NON_CURRICULAR_PICK: NonCurricularPick = { applicationId: "", programId: "", programName: "", yearMonth: "" };

interface Option extends NonCurricularPick {
  key: string;
}

function toYearMonth(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** 비교과 인정 = 비교과 인정 프로그램에 신청해 확정을 거쳐 마일리지 지급완료까지 받은 기록.
 *  신청·확정·반려·미지급은 인정하지 않는다. 비공개로 바뀐 글은 학생이 읽을 수 없어 뺀다. */
export async function listCompletedNonCurricular(studentId: string): Promise<Option[]> {
  const apps = (await listMyProgramApplications(studentId)).filter((a) => a.status === "지급완료");
  if (apps.length === 0) return [];
  const programs = await getProgramsByIds(apps.map((a) => a.programId));
  const result: Option[] = [];
  for (const a of apps) {
    const program = programs[a.programId];
    const session = program?.sessions.find((s) => s.id === a.sessionId);
    if (!program?.isNonCurricular || !session || !sessionEnded(session)) continue;
    result.push({
      key: a.id,
      applicationId: a.id,
      programId: program.id,
      programName: program.sessions.length > 1 ? `${program.title} (${a.sessionRound}회차)` : program.title,
      yearMonth: toYearMonth(session.runEnd),
    });
  }
  return result;
}

/** 참여 예정으로 고를 수 있는 비교과 인정 프로그램 — 아직 끝나지 않은 회차가 있는 공개 글. */
async function listPlannableNonCurricular(): Promise<Option[]> {
  const now = Date.now();
  return (await listPublishedNonCurricularPrograms())
    .filter((p) => p.sessions.some((s) => s.runEnd > now))
    .map((p) => ({ key: p.id, applicationId: "", programId: p.id, programName: p.title, yearMonth: "" }));
}

/**
 * 비교과 프로그램 선택 — 직접 입력 없이 목록에서만 고른다.
 * - completed: 본인이 지급완료까지 받은 비교과 인정 프로그램(중고급 이수 신청, 이수요건 확인 "이미 참여함")
 * - planned: 아직 끝나지 않은 비교과 인정 프로그램(이수요건 확인 "참여 예정")
 * 고를 게 없으면 신청할 수 없다는 안내와 프로그램 게시판 링크를 보여준다. 서버 규칙도 같은 조건을 검사한다.
 */
export function NonCurricularPicker({
  studentId,
  mode,
  value,
  onChange,
}: {
  studentId: string;
  mode: "completed" | "planned";
  value: NonCurricularPick;
  onChange: (pick: NonCurricularPick) => void;
}) {
  const [options, setOptions] = useState<Option[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setOptions(null);
    setError(false);
    (mode === "completed" ? listCompletedNonCurricular(studentId) : listPlannableNonCurricular())
      .then((list) => !cancelled && setOptions(list))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [studentId, mode]);

  if (error) {
    return <p className="text-xs text-danger">비교과 프로그램 목록을 불러오지 못했어요. 새로고침해 주세요.</p>;
  }
  if (options === null) {
    return (
      <SkeletonRegion label="비교과 프로그램 목록을 불러오는 중">
        <Skeleton className="h-10 w-full rounded-xl" />
      </SkeletonRegion>
    );
  }
  if (options.length === 0) {
    return (
      <div className="flex gap-2 rounded-xl border border-warning/30 bg-warning-light px-3.5 py-3 text-xs leading-relaxed text-warning">
        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
        <p>
          {mode === "completed" ? (
            <>
              비교과로 인정된 참여 기록이 없어 지금은 신청할 수 없어요. 비교과 인정은{" "}
              <b>프로그램 게시판의 &ldquo;비교과 인정&rdquo; 프로그램에 신청해 확정되고 마일리지 지급까지 받은 경우</b>
              에만 돼요.{" "}
            </>
          ) : (
            <>지금 참여할 수 있는 비교과 인정 프로그램이 없어요. </>
          )}
          <Link href="/programs" className="font-bold underline">
            프로그램 게시판 보기
          </Link>
        </p>
      </div>
    );
  }

  const selected = options.find((o) =>
    mode === "completed" ? o.applicationId === value.applicationId : o.programId === value.programId
  );
  return (
    <div>
      <Select
        value={selected?.key ?? ""}
        onChange={(e) => {
          const picked = options.find((o) => o.key === e.target.value);
          onChange(
            picked
              ? {
                  applicationId: picked.applicationId,
                  programId: picked.programId,
                  programName: picked.programName,
                  yearMonth: picked.yearMonth,
                }
              : EMPTY_NON_CURRICULAR_PICK
          );
        }}
      >
        <option value="">{mode === "completed" ? "이수한 비교과 프로그램 선택" : "참여 예정 비교과 프로그램 선택"}</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.programName}
            {o.yearMonth && ` (${o.yearMonth.replace("-", ".")} 이수)`}
          </option>
        ))}
      </Select>
      <p className="mt-1.5 text-xs text-muted">
        {mode === "completed"
          ? "프로그램 게시판의 비교과 인정 프로그램 중, 확정되어 마일리지 지급까지 받은 프로그램만 고를 수 있어요."
          : "프로그램 게시판에서 모집 중이거나 진행 예정인 비교과 인정 프로그램만 고를 수 있어요."}
      </p>
    </div>
  );
}
