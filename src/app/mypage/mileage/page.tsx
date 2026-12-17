"use client";

import Link from "next/link";
import { useStudentConsole, type StudentConsoleData } from "@/components/mypage/StudentConsoleData";
import { ConsoleLoading, EmptyState, ReasonNote, SectionTitle, StudentPageHeader } from "@/components/mypage/ui";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { summarizeApprovedBySemester } from "@/lib/firestore/mileageApplications";
import { cn } from "@/lib/utils/cn";

export default function MyMileagePage() {
  const { data, error, reload } = useStudentConsole();
  return (
    <div>
      <StudentPageHeader
        title="마일리지 내역"
        description="신청한 마일리지의 처리 결과와 학기별 승인 점수를 확인하세요."
        actions={
          <Link href="/mypage/mileage/apply">
            <Button>마일리지 신청</Button>
          </Link>
        }
      />
      {data ? <MileageContent data={data} /> : <ConsoleLoading error={error} onRetry={reload} />}
    </div>
  );
}

function MileageContent({ data }: { data: StudentConsoleData }) {
  const { applications, currentSemester } = data;
  const bySemester = summarizeApprovedBySemester(applications);
  return (
    <div className="flex flex-col gap-6">
      {bySemester.length > 0 && (
        <section>
          <SectionTitle title="학기별 승인 마일리지" />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {bySemester.map((row) => {
              const isCurrent = currentSemester?.name === row.semester;
              return (
                <div
                  key={row.semester}
                  className={cn(
                    "rounded-2xl border bg-white px-4 py-3",
                    isCurrent ? "border-primary/40" : "border-border/70"
                  )}
                >
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                    {row.semester}
                    {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="현재 학기" />}
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-foreground">
                    {row.mileage}
                    <span className="ml-0.5 text-xs font-bold text-muted">점</span>
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionTitle title="마일리지 신청 내역" count={applications.length} />
        {applications.length === 0 ? (
          <EmptyState text="아직 신청한 마일리지가 없어요." href="/mypage/mileage/apply" linkLabel="마일리지 신청하기" />
        ) : (
          <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-white">
            {applications.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={a.status} />
                    {a.recalled && <Badge tone="danger">회수됨</Badge>}
                    {a.paid && <Badge tone="success">지급완료</Badge>}
                  </div>
                  <p className="mt-2 font-semibold text-foreground">{a.activityName}</p>
                  {a.details && (
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-muted">{a.details}</p>
                  )}
                  <p className="mt-1 text-xs text-muted">
                    {new Date(a.appliedAt).toLocaleDateString("ko-KR")} 신청 · {a.semester ?? "학기 미지정"} ·{" "}
                    {a.category}
                  </p>
                  {a.status === "반려" && a.note && <ReasonNote label="반려 사유" text={a.note} />}
                  {a.recalled && a.recallReason && <ReasonNote label="회수 사유" text={a.recallReason} />}
                </div>
                <p className="shrink-0 text-lg font-extrabold text-foreground">
                  {a.mileage}
                  <span className="ml-0.5 text-xs font-bold text-muted">점</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
