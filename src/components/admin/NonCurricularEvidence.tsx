import { BadgeCheck } from "lucide-react";
import type { NonCurricularParticipation } from "@/lib/firestore/programs";

function yearMonth(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** 관리자 전용 — 학번 옆 "비교과 참여 인정" 배지. 사이트 프로그램 게시판의 비교과 인정 프로그램에서
 *  지급완료까지 처리된 이력이 있을 때만 보인다. */
export function NonCurricularBadge({ participations }: { participations: NonCurricularParticipation[] | undefined }) {
  if (!participations || participations.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success-light px-2.5 py-1 text-xs font-semibold text-success">
      <BadgeCheck size={12} /> 비교과 참여 인정
    </span>
  );
}

/** 신청서에 담긴 비교과 선택이 무엇인지 — 대시보드 비교과 칸 맨 위에 크게 보여준다.
 *  - 고른 기록이 실제 지급완료 비교과 기록이면 "비교과 인정"
 *  - 이수요건 확인의 "참여 예정"이면 "참여 예정 · 비교과 인정 프로그램"
 *  - 직접 입력하던 시절의 신청이면 "직접 입력(예전 신청)" — 아래 참여 이력과 대조해 판정한다. */
export function NonCurricularPickStatus({
  applicationId,
  programId,
  planned,
  participations,
  loaded,
}: {
  applicationId?: string;
  programId?: string;
  planned?: boolean;
  participations: NonCurricularParticipation[] | undefined;
  loaded: boolean;
}) {
  if (planned && programId) {
    return (
      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-primary-light px-2.5 py-1 text-xs font-bold text-primary-dark">
        참여 예정 · 비교과 인정 프로그램
      </span>
    );
  }
  if (applicationId) {
    if (!loaded) return null;
    const verified = participations?.some((p) => p.applicationId === applicationId);
    return verified ? (
      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-success px-2.5 py-1 text-xs font-bold text-white">
        <BadgeCheck size={13} /> 비교과 인정
      </span>
    ) : (
      // 신청 뒤에 관리자가 그 참여를 미지급 등으로 바꾼 경우
      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-danger-light px-2.5 py-1 text-xs font-bold text-danger">
        고른 참여 기록이 지금은 지급완료가 아님
      </span>
    );
  }
  return (
    <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-warning-light px-2.5 py-1 text-xs font-bold text-warning">
      직접 입력 (예전 신청)
    </span>
  );
}

/** 관리자 전용 — 비교과 항목 아래에 붙는 참여 이력. 학생이 적은 프로그램명과 대조해 바로 판정할 수 있게 한다. */
export function NonCurricularEvidence({
  participations,
  loaded,
}: {
  participations: NonCurricularParticipation[] | undefined;
  /** 참여 이력을 다 불러왔는지 — 불러오기 전에는 "이력 없음"을 띄우지 않는다. */
  loaded: boolean;
}) {
  if (!loaded) return null;
  if (!participations || participations.length === 0) {
    return <p className="mt-2 text-[11px] text-muted">사이트 비교과 프로그램 참여 이력 없음</p>;
  }
  return (
    <div className="mt-2 rounded-lg border border-success/25 bg-white/70 px-2.5 py-2">
      <p className="flex items-center gap-1 text-[11px] font-bold text-success">
        <BadgeCheck size={12} /> 비교과 참여 인정 ({participations.length}건)
      </p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {participations.map((p) => (
          <li key={p.applicationId} className="text-[11px] leading-snug text-foreground/80">
            {p.programTitle}
            {p.multiSession && ` (${p.sessionRound}회차)`}
            <span className="ml-1 text-muted">{yearMonth(p.runEnd)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
