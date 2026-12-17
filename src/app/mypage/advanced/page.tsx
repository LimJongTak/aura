"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AdvancedPaidNotice } from "@/components/advanced/AdvancedCompleter";
import { MyCertificatesSection } from "@/components/mypage/MyCertificatesSection";
import { useStudentConsole, type StudentConsoleData } from "@/components/mypage/StudentConsoleData";
import { TrackCompletionSection } from "@/components/mypage/TrackCompletionSection";
import {
  ConsoleLoading,
  DetailItem,
  EmptyState,
  ReasonNote,
  SectionTitle,
  StudentPageHeader,
} from "@/components/mypage/ui";
import { StorageFileLink } from "@/components/StorageFileLink";
import { Badge, EligibilityStatusBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DEFAULT_ELIGIBILITY_CRITERIA } from "@/lib/firestore/eligibilityChecks";
import type { CriterionStatus } from "@/types/models";

const CRITERION_TONE: Record<CriterionStatus, "success" | "danger" | "muted"> = {
  충족: "success",
  미충족: "danger",
  검토중: "muted",
};

function CriterionMiniBadge({ label, status }: { label: string; status: CriterionStatus }) {
  return (
    <Badge tone={CRITERION_TONE[status]}>
      {label} {status}
    </Badge>
  );
}

export default function MyAdvancedPage() {
  const { student, data, error, reload } = useStudentConsole();
  const canApply = student.isParticipating && !!data && data.advancedPayments.length === 0;
  return (
    <div>
      <StudentPageHeader
        title="중고급 이수 현황"
        description="이수요건 확인 결과, 이수 신청 결과, 이수증과 과목별 이수 여부를 확인하세요."
        actions={
          canApply && (
            <>
              <Link href="/mypage/advanced/eligibility">
                <Button variant="outline">이수요건 확인</Button>
              </Link>
              <Link href="/mypage/advanced/apply">
                <Button>중고급 이수 신청</Button>
              </Link>
            </>
          )
        }
      />
      {data ? <AdvancedContent data={data} /> : <ConsoleLoading error={error} onRetry={reload} />}
    </div>
  );
}

function AdvancedContent({ data }: { data: StudentConsoleData }) {
  const { student, isPreview } = useStudentConsole();
  const { advanced, advancedPayments, eligibilityChecks } = data;
  const hasAdvancedPaid = advancedPayments.length > 0;
  const paidAdvancedSemesters = new Set(advancedPayments.map((p) => p.semester));
  return (
    <div className="flex flex-col gap-6">
      {hasAdvancedPaid && !isPreview && <MyCertificatesSection />}
      <section>
        <SectionTitle title="이수요건 확인 결과" count={eligibilityChecks.length} />
        {eligibilityChecks.length === 0 ? (
          <EmptyState
            text="이수요건 확인 신청 내역이 없어요."
            href={student.isParticipating ? "/mypage/advanced/eligibility" : undefined}
            linkLabel="이수요건 확인 신청하기"
          />
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {eligibilityChecks.map((e) => {
              const criteria = e.criteria ?? DEFAULT_ELIGIBILITY_CRITERIA;
              return (
                <Card key={e.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <EligibilityStatusBadge status={e.status} />
                      <p className="mt-2 font-semibold text-foreground">
                        {e.targetSemester} · {e.level}
                      </p>
                    </div>
                    {e.status === "충족" && (
                      <Link href={`/mypage/advanced/apply?fromEligibility=${e.id}`}>
                        <Button size="sm">
                          중고급 이수 신청하기 <ChevronRight size={14} />
                        </Button>
                      </Link>
                    )}
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <DetailItem label="이수 교과목" value={e.subjects?.map((s) => s.subjectName).join(" / ") || "-"} />
                    <DetailItem
                      label="몰입형 / 비교과"
                      value={`${e.immersive?.subjectName ?? "-"} / ${e.nonCurricularProgram ?? "-"}${
                        e.nonCurricularPlanned ? " (예정)" : e.nonCurricularYearMonth ? ` (${e.nonCurricularYearMonth})` : ""
                      }`}
                    />
                  </dl>
                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    <CriterionMiniBadge label="이수교과목1" status={criteria.subject1} />
                    <CriterionMiniBadge label="이수교과목2" status={criteria.subject2} />
                    <CriterionMiniBadge label="몰입형" status={criteria.immersive} />
                    <CriterionMiniBadge label="비교과" status={criteria.nonCurricular} />
                    {e.transcriptFileUrl && (
                      <StorageFileLink
                        href={e.transcriptFileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-auto text-xs font-semibold text-primary hover:underline"
                      >
                        성적증명서 보기
                      </StorageFileLink>
                    )}
                  </div>
                  {e.status === "미충족" && e.note && <ReasonNote label="미충족 사유" text={e.note} />}
                  {e.status !== "미충족" && e.note && (
                    <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-xs text-muted">메모: {e.note}</p>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <SectionTitle title="중고급 이수 신청 내역" count={advanced.length} />
        {hasAdvancedPaid && <AdvancedPaidNotice payments={advancedPayments} />}
        {advanced.length === 0 ? (
          <EmptyState
            text="중고급 이수 신청 내역이 없어요."
            href={student.isParticipating && !hasAdvancedPaid ? "/mypage/advanced/apply" : undefined}
            linkLabel="중고급 이수 신청하기"
          />
        ) : (
          <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-white">
            {advanced.map((a) => (
              <li key={a.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={a.status} />
                  {a.status === "승인" && paidAdvancedSemesters.has(a.targetSemester) && (
                    <Badge tone="success">지급완료</Badge>
                  )}
                </div>
                <p className="mt-2 font-semibold text-foreground">
                  {a.targetSemester} · {a.level}
                </p>
                <p className="mt-1 text-xs text-muted">
                  교과목 {a.subjects?.map((s) => s.subjectName).join(" / ") || "-"} · 몰입형{" "}
                  {a.immersive?.subjectName ?? "-"} · 비교과 {a.nonCurricularProgram ?? "-"}
                </p>
                {a.status === "반려" && a.note && <ReasonNote label="반려 사유" text={a.note} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      {student.isParticipating && (
        <TrackCompletionSection student={student} isPreview={isPreview} />
      )}
    </div>
  );
}
