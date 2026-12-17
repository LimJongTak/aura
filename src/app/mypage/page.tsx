"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, ChevronRight, ClipboardList, GraduationCap, ListChecks, type LucideIcon } from "lucide-react";
import { AdvancedCompleterBadge, paidAdvancedLevel } from "@/components/advanced/AdvancedCompleter";
import { PrivateInfoRows } from "@/components/mypage/PrivateInfo";
import { useStudentConsole, type StudentConsoleData } from "@/components/mypage/StudentConsoleData";
import { ConsoleLoading, EmptyState, MiniStat, SectionTitle, StudentPageHeader } from "@/components/mypage/ui";
import { MyPageNotificationCard } from "@/components/notifications/MyPageNotificationCard";
import { ProgramApplicationStatusBadge } from "@/components/programs/shared";
import { Badge, EligibilityStatusBadge, StatusBadge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { formatDate } from "@/lib/firestore/programs";
import type { Semester } from "@/types/models";

/** 예전 알림·북마크의 /mypage?tab=advanced 같은 주소를 새 화면으로 보낸다. */
const LEGACY_TABS: Record<string, string> = {
  mileage: "/mypage/mileage",
  programs: "/mypage/programs",
  advanced: "/mypage/advanced",
};

const RECENT_COUNT = 6;

export default function MyPageHome() {
  const router = useRouter();
  const { student, data, error, reload } = useStudentConsole();

  useEffect(() => {
    const target = LEGACY_TABS[new URLSearchParams(window.location.search).get("tab") ?? ""];
    if (target) router.replace(target);
  }, [router]);

  return (
    <div>
      <StudentPageHeader
        title={
          <>
            {student.name}님의 대시보드
            {student.isParticipating && (
              <span className="rounded-full bg-primary-light px-2 py-0.5 text-xs font-semibold text-primary-dark">참여학과</span>
            )}
            {!!data?.advancedPayments.length && (
              <AdvancedCompleterBadge level={paidAdvancedLevel(data.advancedPayments, data.advanced)} />
            )}
          </>
        }
        description={`${student.studentId} · ${student.department}`}
      />
      {data ? <HomeContent data={data} /> : <ConsoleLoading error={error} onRetry={reload} />}
    </div>
  );
}

function HomeContent({ data }: { data: StudentConsoleData }) {
  const { student, isPreview } = useStudentConsole();
  const { summary, settings, currentSemester, programApps, advanced, eligibilityChecks, advancedPayments } = data;

  const finalized = !!(settings?.isFinalized && settings.conversionRate);
  const convertedAmount = finalized ? summary.approvedMileage * (settings?.conversionRate ?? 0) : 0;
  const capPct = finalized ? Math.min(100, Math.round((convertedAmount / summary.semesterCap) * 100)) : 0;
  const canApplyAdvanced = student.isParticipating && advancedPayments.length === 0;
  const programInProgress = programApps.filter((a) => a.status === "신청" || a.status === "확정").length;
  const advancedPending =
    advanced.filter((a) => a.status === "검토중").length + eligibilityChecks.filter((e) => e.status === "검토중").length;
  const showAdvanced = student.isParticipating || advanced.length > 0 || eligibilityChecks.length > 0;

  const actions: { href: string; label: string; hint: string; icon: LucideIcon }[] = [
    { href: "/mypage/mileage/apply", label: "마일리지 신청", hint: applyWindowText(currentSemester), icon: ClipboardList },
    ...(canApplyAdvanced
      ? [
          { href: "/mypage/advanced/eligibility", label: "이수요건 확인", hint: "요건이 되는지 먼저 확인받기", icon: ListChecks },
          { href: "/mypage/advanced/apply", label: "중고급 이수 신청", hint: "이수를 마친 뒤 장학금 신청", icon: GraduationCap },
        ]
      : []),
    { href: "/programs", label: "프로그램 찾기", hint: "모집 중인 프로그램 보기", icon: CalendarCheck },
  ];

  const recent = recentApplications(data);

  return (
    <div className="flex flex-col gap-6">
      {/* 전화번호·계좌가 빠졌을 때만 홈에서 바로 등록하게 하고, 다 있으면 "내 정보"에서만 보여준다. */}
      {!isPreview && (!data.contact || !data.bankAccount) && <PrivateInfoRows />}

      <MyPageNotificationCard studentId={student.studentId} />

      <section>
        <SectionTitle title="신청하기" />
        <div className={actions.length === 4 ? "mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" : "mt-3 grid gap-2 sm:grid-cols-2"}>
          {actions.map(({ href, label, hint, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex items-center gap-3 rounded-2xl border border-border/70 bg-white px-4 py-3.5 transition hover:border-primary/50"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                <Icon size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-foreground">{label}</span>
                <span className="block break-keep text-xs text-muted">{hint}</span>
              </span>
              <ChevronRight size={15} className="shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle title="이번 학기 마일리지" action={{ href: "/mypage/mileage", label: "내역 보기" }} />
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Card className="p-5 md:col-span-2">
            <p className="text-sm font-semibold text-muted">
              {currentSemester ? `${currentSemester.name} 승인 마일리지` : "승인 마일리지"}
            </p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight text-foreground">
              {summary.approvedMileage}
              <span className="ml-1 text-lg font-bold text-muted">점</span>
            </p>
            <div className="mt-4 border-t border-border/70 pt-4">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-muted">예상 환산금액</span>
                <span className="font-bold text-foreground">
                  {finalized ? `${convertedAmount.toLocaleString()}원` : "사업단 확정 대기"}
                </span>
              </div>
              {finalized && (
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${capPct}%` }} />
                </div>
              )}
              <p className="mt-2 text-xs text-muted">
                학기 한도 {summary.semesterCap.toLocaleString()}원
                {finalized ? ` · 한도 대비 ${capPct}%` : " · 1점당 금액은 학기 말에 사업단이 확정해요"}
              </p>
            </div>
          </Card>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
            <MiniStat label="검토중인 신청" value={summary.pendingCount} tone="warning" href="/mypage/mileage" />
            <MiniStat label="반려된 신청" value={summary.rejectedCount} tone="danger" href="/mypage/mileage" />
          </div>
        </div>
      </section>

      <section>
        <SectionTitle title="최근 신청" />
        <div className={showAdvanced ? "mt-3 grid grid-cols-2 gap-3" : "mt-3 grid gap-3"}>
          <MiniStat label="진행 중인 프로그램" value={programInProgress} tone="warning" href="/mypage/programs" />
          {showAdvanced && (
            <MiniStat label="중고급 이수 검토중" value={advancedPending} tone="warning" href="/mypage/advanced" />
          )}
        </div>
        {recent.length === 0 ? (
          <EmptyState text="아직 신청한 내역이 없어요." href="/mypage/mileage/apply" linkLabel="마일리지 신청하기" />
        ) : (
          <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-white">
            {recent.map((r) => (
              <li key={r.key}>
                <Link href={r.href} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{r.title}</span>
                    <span className="block text-xs text-muted">
                      {r.kind} · {formatDate(r.appliedAt)}
                    </span>
                  </span>
                  {r.badge}
                  <ChevronRight size={15} className="shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** "마일리지 신청" 바로가기에 붙는 신청 기간 한 줄. */
function applyWindowText(semester: Semester | null): string {
  const start = semester?.mileageApplyStart;
  const end = semester?.mileageApplyEnd;
  if (!start || !end) return "신청 기간은 공지사항에서 안내해요";
  const now = Date.now();
  if (now < start) return `${formatDate(start)}부터 신청할 수 있어요`;
  if (now > end) return "지금은 신청 기간이 아니에요";
  return `신청 기간 · ${formatDate(end)}까지`;
}

function recentApplications(data: StudentConsoleData) {
  return [
    ...data.applications.map((a) => ({
      key: `m-${a.id}`,
      kind: "마일리지",
      title: a.activityName,
      appliedAt: a.appliedAt,
      href: "/mypage/mileage",
      badge: a.recalled ? <Badge tone="danger">회수됨</Badge> : <StatusBadge status={a.status} />,
    })),
    ...data.advanced.map((a) => ({
      key: `a-${a.id}`,
      kind: "중고급 이수 신청",
      title: `${a.targetSemester} · ${a.level}`,
      appliedAt: a.appliedAt,
      href: "/mypage/advanced",
      badge: <StatusBadge status={a.status} />,
    })),
    ...data.eligibilityChecks.map((e) => ({
      key: `e-${e.id}`,
      kind: "이수요건 확인",
      title: `${e.targetSemester} · ${e.level}`,
      appliedAt: e.appliedAt,
      href: "/mypage/advanced",
      badge: <EligibilityStatusBadge status={e.status} />,
    })),
    ...data.programApps.map((a) => ({
      key: `p-${a.id}`,
      kind: "프로그램",
      title: `${a.programTitle} · ${a.sessionRound}회차`,
      appliedAt: a.appliedAt,
      href: "/mypage/programs",
      badge: <ProgramApplicationStatusBadge status={a.status} />,
    })),
  ]
    .sort((a, b) => b.appliedAt - a.appliedAt)
    .slice(0, RECENT_COUNT);
}
