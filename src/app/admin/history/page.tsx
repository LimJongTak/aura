"use client";

import { StorageFileLink } from "@/components/StorageFileLink";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpenCheck, Download, FileText, Search, Sparkles, Users2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Badge, EligibilityStatusBadge, StatusBadge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/admin/PageHeader";
import { InfoField } from "@/components/admin/InfoField";
import { Pagination } from "@/components/admin/Pagination";
import { listProcessedMileageApplications, updateMileageApplicationStatus } from "@/lib/firestore/mileageApplications";
import {
  listProcessedAdvancedApplications,
  updateAdvancedApplicationStatus,
} from "@/lib/firestore/advancedApplications";
import { listProcessedEligibilityChecks } from "@/lib/firestore/eligibilityChecks";
import { listSemesters } from "@/lib/firestore/semesters";
import { exportEligibilityChecksExcel } from "@/lib/excel/eligibilityChecksExport";
import { ExternalUrlNotice } from "@/components/admin/ExternalUrlNotice";
import type {
  AdvancedApplication,
  ApplicationStatus,
  CompletedSubjectEntry,
  EligibilityCheck,
  EligibilityCheckStatus,
  MileageApplication,
  Semester,
} from "@/types/models";

const STATUS_FILTERS: ("전체" | ApplicationStatus)[] = ["전체", "승인", "반려"];
const STATUS_CHANGE_OPTIONS: ApplicationStatus[] = ["승인", "반려", "검토중"];
const ELIGIBILITY_STATUS_FILTERS: ("전체" | EligibilityCheckStatus)[] = ["전체", "충족", "미충족"];
const ALL_SEMESTERS = "전체";
const PAGE_SIZE = 10;

// 학기 필터 옵션은 마일리지용 연 단위 이름("2026년도")이라 중고급 신청·이수요건 확인의
// targetSemester("2026학년도 제1학기")와 문자열이 같을 수 없다 — 연도로 맞춰 비교한다.
function sameYear(yearSemester: string, targetSemester: string): boolean {
  const year = yearSemester.match(/\d{4}/)?.[0];
  return year ? targetSemester.match(/\d{4}/)?.[0] === year : yearSemester === targetSemester;
}

/** 검색어가 이름·학번 또는 내용 항목 중 하나에 들어있는지 — 띄어쓰기·대소문자는 무시한다
 *  (예: "국내" → 활동명 "국내 경진대회/공모전 수상"). */
const normalize = (s: string) => s.replace(/\s+/g, "").toLowerCase();

function matchesSearch(q: string, fields: (string | undefined)[]): boolean {
  const needle = normalize(q);
  return !needle || fields.some((f) => typeof f === "string" && normalize(f).includes(needle));
}

// 엑셀에서 옮겨온 예전 신청 문서는 교과목 항목이 비어 있을 수 있다.
const subjectFields = (s: CompletedSubjectEntry | undefined) => (s ? [s.program, s.subjectName] : []);

function mileageSearchFields(a: MileageApplication) {
  return [a.studentName, a.studentId, a.activityName, a.details, a.category, a.note, a.recallReason];
}

function advancedSearchFields(a: AdvancedApplication | EligibilityCheck) {
  return [
    a.studentName,
    a.studentId,
    a.department,
    ...(a.subjects ?? []).flatMap(subjectFields),
    ...subjectFields(a.immersive),
    a.nonCurricularProgram,
    a.note,
  ];
}

type Category = "mileage" | "advanced" | "eligibility";

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
        active ? "bg-primary text-white" : "border border-border text-muted hover:border-primary hover:text-primary"
      }`}
    >
      {children}
    </button>
  );
}

/** 처리일시가 [from, to] 날짜 범위(포함) 안에 있는지 확인한다. 빈 값은 해당 경계를 무시한다. */
function inDateRange(processedAt: number | undefined, from: string, to: string): boolean {
  if (!from && !to) return true;
  if (!processedAt) return false;
  if (from && processedAt < new Date(`${from}T00:00:00`).getTime()) return false;
  if (to && processedAt > new Date(`${to}T23:59:59`).getTime()) return false;
  return true;
}

const STATUS_CHANGE_LABEL: Record<ApplicationStatus, string> = { 승인: "승인", 반려: "반려", 검토중: "대기" };

function StatusChangeMenu({
  status,
  busy,
  onChange,
}: {
  status: ApplicationStatus;
  busy: boolean;
  onChange: (next: ApplicationStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-block" onMouseLeave={() => setOpen(false)}>
      <Button size="sm" variant="outline" loading={busy} onClick={() => setOpen((v) => !v)}>
        변경
      </Button>
      {open && (
        <div className="absolute right-0 z-10 mt-1 w-24 overflow-hidden rounded-xl border border-border bg-white shadow-lg">
          {STATUS_CHANGE_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={opt === status}
              onClick={() => {
                setOpen(false);
                onChange(opt);
              }}
              className={`block w-full px-3 py-2 text-left text-xs font-medium transition ${
                opt === status ? "cursor-default text-muted/50" : "text-foreground hover:bg-surface"
              }`}
            >
              {STATUS_CHANGE_LABEL[opt]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 상태 배지 옆에 지급완료/회수됨 여부를 함께 보여준다 (읽기 전용 — 실제 처리는
 *  학생 상세보기에서 한다. 여기서 모든 걸 처리하면 표가 너무 복잡해진다). */
function PaidRecalledTags({ app }: { app: MileageApplication }) {
  if (!app.paid && !app.recalled) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {app.recalled && (
        <Badge
          tone="danger"
          title={[app.recalledAt ? new Date(app.recalledAt).toLocaleString("ko-KR") : null, app.recallReason]
            .filter(Boolean)
            .join(" · ")}
        >
          회수됨
        </Badge>
      )}
      {app.paid && <Badge tone="success">지급완료</Badge>}
    </div>
  );
}

export default function AdminHistoryPage() {
  const [mileageApps, setMileageApps] = useState<MileageApplication[]>([]);
  const [advancedApps, setAdvancedApps] = useState<AdvancedApplication[]>([]);
  const [eligibilityChecks, setEligibilityChecks] = useState<EligibilityCheck[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [category, setCategory] = useState<Category>("mileage");
  const [mileageStatus, setMileageStatus] = useState<"전체" | ApplicationStatus>("전체");
  const [advancedStatus, setAdvancedStatus] = useState<"전체" | ApplicationStatus>("전체");
  const [eligibilityStatus, setEligibilityStatus] = useState<"전체" | EligibilityCheckStatus>("전체");
  const [search, setSearch] = useState("");
  const [semesterFilter, setSemesterFilter] = useState(ALL_SEMESTERS);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [mileagePage, setMileagePage] = useState(1);
  const [advancedPage, setAdvancedPage] = useState(1);
  const [eligibilityPage, setEligibilityPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setDataLoading(true);
    setLoadError(null);
    try {
      const [m, a, el, s] = await Promise.all([
        listProcessedMileageApplications(),
        listProcessedAdvancedApplications(),
        listProcessedEligibilityChecks(),
        listSemesters(),
      ]);
      setMileageApps(m);
      setAdvancedApps(a);
      setEligibilityChecks(el);
      setSemesters(s);
    } catch {
      setLoadError("처리 내역을 불러오지 못했습니다. 새로고침해서 다시 시도해주세요.");
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    setMileagePage(1);
    setAdvancedPage(1);
    setEligibilityPage(1);
  }, [search, dateFrom, dateTo, semesterFilter]);

  useEffect(() => setMileagePage(1), [mileageStatus]);
  useEffect(() => setAdvancedPage(1), [advancedStatus]);
  useEffect(() => setEligibilityPage(1), [eligibilityStatus]);

  const filteredMileage = useMemo(() => {
    const q = search.trim();
    return mileageApps.filter((a) => {
      if (mileageStatus !== "전체" && a.status !== mileageStatus) return false;
      if (!matchesSearch(q, mileageSearchFields(a))) return false;
      if (semesterFilter !== ALL_SEMESTERS && a.semester !== semesterFilter) return false;
      if (!inDateRange(a.processedAt, dateFrom, dateTo)) return false;
      return true;
    });
  }, [mileageApps, mileageStatus, search, semesterFilter, dateFrom, dateTo]);

  const filteredAdvanced = useMemo(() => {
    const q = search.trim();
    return advancedApps.filter((a) => {
      if (advancedStatus !== "전체" && a.status !== advancedStatus) return false;
      if (!matchesSearch(q, advancedSearchFields(a))) return false;
      if (semesterFilter !== ALL_SEMESTERS && !sameYear(semesterFilter, a.targetSemester)) return false;
      if (!inDateRange(a.processedAt, dateFrom, dateTo)) return false;
      return true;
    });
  }, [advancedApps, advancedStatus, search, semesterFilter, dateFrom, dateTo]);

  const filteredEligibility = useMemo(() => {
    const q = search.trim();
    return eligibilityChecks.filter((e) => {
      if (eligibilityStatus !== "전체" && e.status !== eligibilityStatus) return false;
      if (!matchesSearch(q, advancedSearchFields(e))) return false;
      if (semesterFilter !== ALL_SEMESTERS && !sameYear(semesterFilter, e.targetSemester)) return false;
      if (!inDateRange(e.processedAt, dateFrom, dateTo)) return false;
      return true;
    });
  }, [eligibilityChecks, eligibilityStatus, search, semesterFilter, dateFrom, dateTo]);

  const mileageTotalPages = Math.max(1, Math.ceil(filteredMileage.length / PAGE_SIZE));
  const advancedTotalPages = Math.max(1, Math.ceil(filteredAdvanced.length / PAGE_SIZE));
  const eligibilityTotalPages = Math.max(1, Math.ceil(filteredEligibility.length / PAGE_SIZE));
  const pagedMileage = filteredMileage.slice((mileagePage - 1) * PAGE_SIZE, mileagePage * PAGE_SIZE);
  const pagedAdvanced = filteredAdvanced.slice((advancedPage - 1) * PAGE_SIZE, advancedPage * PAGE_SIZE);
  const pagedEligibility = filteredEligibility.slice(
    (eligibilityPage - 1) * PAGE_SIZE,
    eligibilityPage * PAGE_SIZE
  );

  async function handleMileageChange(id: string, next: ApplicationStatus) {
    let reason: string | undefined;
    if (next === "반려") {
      const input = prompt("반려 사유를 입력해주세요.");
      if (input === null) return;
      if (!input.trim()) {
        alert("반려 사유를 입력해주세요.");
        return;
      }
      reason = input.trim();
    } else {
      if (!confirm(`이 신청의 상태를 "${STATUS_CHANGE_LABEL[next]}"(으)로 변경할까요?`)) return;
    }
    setBusyId(id);
    try {
      await updateMileageApplicationStatus(id, next, reason);
      await refresh();
    } catch {
      alert("상태 변경에 실패했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdvancedChange(id: string, next: ApplicationStatus) {
    let reason: string | undefined;
    if (next === "반려") {
      const input = prompt("반려 사유를 입력해주세요.");
      if (input === null) return;
      if (!input.trim()) {
        alert("반려 사유를 입력해주세요.");
        return;
      }
      reason = input.trim();
    } else {
      if (!confirm(`이 신청의 상태를 "${STATUS_CHANGE_LABEL[next]}"(으)로 변경할까요?`)) return;
    }
    setBusyId(id);
    try {
      await updateAdvancedApplicationStatus(id, next, reason);
      await refresh();
    } catch {
      alert("상태 변경에 실패했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      setBusyId(null);
    }
  }

  function handleEligibilityExport() {
    const semesterLabel = semesterFilter === ALL_SEMESTERS ? "전체학기" : semesterFilter;
    const statusLabel = eligibilityStatus === "전체" ? "전체" : eligibilityStatus;
    exportEligibilityChecksExcel(`${semesterLabel}_${statusLabel}`, filteredEligibility);
  }

  return (
    <div>
      <PageHeader
        title="처리 내역"
        description="승인·반려 처리가 완료된 마일리지·중고급 이수 신청, 그리고 결과가 확정된 중고급 이수요건 확인 내역입니다."
      />

      {loadError && (
        <p className="mt-4 rounded-xl bg-danger-light px-4 py-3 text-sm font-medium text-danger">{loadError}</p>
      )}

      <div className="mt-5 flex gap-2">
        <TabButton active={category === "mileage"} onClick={() => setCategory("mileage")}>
          마일리지 신청 ({filteredMileage.length})
        </TabButton>
        <TabButton active={category === "advanced"} onClick={() => setCategory("advanced")}>
          중고급 이수 신청 ({filteredAdvanced.length})
        </TabButton>
        <TabButton active={category === "eligibility"} onClick={() => setCategory("eligibility")}>
          이수요건 확인 ({filteredEligibility.length})
        </TabButton>
      </div>

      <Card className="mt-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="이름·학번·활동명 등 내용 검색"
              className="pl-9"
            />
          </div>
          <Select value={semesterFilter} onChange={(e) => setSemesterFilter(e.target.value)} className="sm:w-40">
            <option value={ALL_SEMESTERS}>전체 학기</option>
            {semesters.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </Select>
          <div className="flex shrink-0 items-center gap-2">
            <label className="whitespace-nowrap text-xs font-semibold text-muted">처리일 기간</label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-auto" />
            <span className="text-xs text-muted">~</span>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-auto" />
            {(dateFrom || dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                초기화
              </Button>
            )}
          </div>
        </div>
      </Card>

      {category === "mileage" ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold text-foreground">마일리지 신청 처리 내역 ({filteredMileage.length}건)</h2>
            <div className="flex gap-2">
              {STATUS_FILTERS.map((s) => (
                <TabButton key={s} active={mileageStatus === s} onClick={() => setMileageStatus(s)}>
                  {s}
                </TabButton>
              ))}
            </div>
          </div>
          <p className="mt-2 text-xs text-muted">
            지급완료·회수 처리는 학생 상세보기(학생 관리 → 학생 선택)에서 할 수 있습니다.
          </p>
          {dataLoading ? (
            <Card className="mt-3">
              <p className="text-sm text-muted">불러오는 중...</p>
            </Card>
          ) : filteredMileage.length === 0 ? (
            <Card className="mt-3">
              <p className="text-sm text-muted">처리 내역이 없습니다.</p>
            </Card>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              {pagedMileage.map((a) => (
                <Card key={a.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-bold text-foreground">
                          {a.studentName} <span className="font-normal text-muted">({a.studentId})</span>
                        </p>
                        <Badge tone="muted">{a.category}</Badge>
                        <StatusBadge status={a.status} />
                        <PaidRecalledTags app={a} />
                      </div>
                      <p className="mt-1.5 text-sm text-foreground">{a.activityName}</p>
                      {a.details && (
                        <p className="mt-1.5 whitespace-pre-wrap break-words rounded-lg bg-surface px-3 py-2 text-sm text-foreground">
                          {a.details}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {a.evidenceFileUrl ? (
                          <StorageFileLink
                            href={a.evidenceFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-primary transition hover:border-primary hover:bg-primary-light"
                          >
                            <FileText size={12} /> 증빙 보기
                            <ExternalUrlNotice url={a.evidenceFileUrl} />
                          </StorageFileLink>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted">
                            <FileText size={12} /> 증빙 없음
                          </span>
                        )}
                        {a.semester && <Badge tone="muted">인정 학기 {a.semester}</Badge>}
                      </div>
                      {a.note && <p className="mt-2 text-xs text-muted">비고: {a.note}</p>}
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="text-2xl font-extrabold text-primary">{a.mileage}</span>
                      <span className="ml-0.5 text-sm font-semibold text-muted">점</span>
                      <p className="mt-1 text-xs text-muted">
                        {a.processedAt ? new Date(a.processedAt).toLocaleString("ko-KR") : "-"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex justify-end border-t border-border pt-3.5">
                    <StatusChangeMenu
                      status={a.status}
                      busy={busyId === a.id}
                      onChange={(next) => handleMileageChange(a.id, next)}
                    />
                  </div>
                </Card>
              ))}
            </div>
          )}
          {mileageTotalPages > 1 && (
            <Card className="mt-3 p-0">
              <Pagination page={mileagePage} totalPages={mileageTotalPages} onChange={setMileagePage} />
            </Card>
          )}
        </div>
      ) : category === "advanced" ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold text-foreground">중고급 이수 신청 처리 내역 ({filteredAdvanced.length}건)</h2>
            <div className="flex gap-2">
              {STATUS_FILTERS.map((s) => (
                <TabButton key={s} active={advancedStatus === s} onClick={() => setAdvancedStatus(s)}>
                  {s}
                </TabButton>
              ))}
            </div>
          </div>
          {dataLoading ? (
            <Card className="mt-3">
              <p className="text-sm text-muted">불러오는 중...</p>
            </Card>
          ) : filteredAdvanced.length === 0 ? (
            <Card className="mt-3">
              <p className="text-sm text-muted">처리 내역이 없습니다.</p>
            </Card>
          ) : (
            <div className="mt-3 flex flex-col gap-4">
              {pagedAdvanced.map((a) => (
                <Card key={a.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
                    <div>
                      <p className="text-base font-bold text-foreground">
                        {a.studentName} <span className="font-normal text-muted">({a.studentId})</span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone="muted">{a.targetSemester}</Badge>
                        <Badge tone="muted">{a.level}</Badge>
                        <StatusBadge status={a.status} />
                        {a.transcriptFileUrl ? (
                          <StorageFileLink
                            href={a.transcriptFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-primary transition hover:border-primary hover:bg-primary-light"
                          >
                            <FileText size={12} /> 성적증명서
                            <ExternalUrlNotice url={a.transcriptFileUrl} />
                          </StorageFileLink>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted">
                            <FileText size={12} /> 성적증명서 없음
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-muted">
                        {a.processedAt ? new Date(a.processedAt).toLocaleString("ko-KR") : "-"}
                      </p>
                    </div>
                    <StatusChangeMenu
                      status={a.status}
                      busy={busyId === a.id}
                      onChange={(next) => handleAdvancedChange(a.id, next)}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <InfoField
                      icon={BookOpenCheck}
                      label="이수 교과목 1"
                      detail={
                        a.subjects?.[0] && (
                          <>
                            [{a.subjects[0].program}] {a.subjects[0].subjectName}
                            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                              {a.subjects[0].completedYearMonth}
                              <Badge tone={a.subjects[0].completed === "Y" ? "success" : "warning"}>
                                {a.subjects[0].completed === "Y" ? "이수완료" : "미이수"}
                              </Badge>
                            </span>
                          </>
                        )
                      }
                    />
                    <InfoField
                      icon={BookOpenCheck}
                      label="이수 교과목 2"
                      detail={
                        a.subjects?.[1] && (
                          <>
                            [{a.subjects[1].program}] {a.subjects[1].subjectName}
                            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                              {a.subjects[1].completedYearMonth}
                              <Badge tone={a.subjects[1].completed === "Y" ? "success" : "warning"}>
                                {a.subjects[1].completed === "Y" ? "이수완료" : "미이수"}
                              </Badge>
                            </span>
                          </>
                        )
                      }
                    />
                    <InfoField
                      icon={Sparkles}
                      label="몰입형 교과목"
                      detail={
                        a.immersive && (
                          <>
                            [{a.immersive.program}] {a.immersive.subjectName}
                            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                              {a.immersive.completedYearMonth}
                              <Badge tone={a.immersive.completed === "Y" ? "success" : "warning"}>
                                {a.immersive.completed === "Y" ? "이수완료" : "미이수"}
                              </Badge>
                            </span>
                          </>
                        )
                      }
                    />
                    <InfoField
                      icon={Users2}
                      label="비교과 프로그램"
                      detail={
                        <>
                          {a.nonCurricularProgram}
                          <span className="block text-xs text-muted">{a.nonCurricularYearMonth}</span>
                        </>
                      }
                    />
                  </div>

                  {a.note && <p className="mt-3 text-xs text-muted">비고: {a.note}</p>}
                </Card>
              ))}
            </div>
          )}
          {advancedTotalPages > 1 && (
            <Card className="mt-3 p-0">
              <Pagination page={advancedPage} totalPages={advancedTotalPages} onChange={setAdvancedPage} />
            </Card>
          )}
        </div>
      ) : (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold text-foreground">이수요건 확인 처리 내역 ({filteredEligibility.length}건)</h2>
            <div className="flex flex-wrap items-center gap-2">
              {ELIGIBILITY_STATUS_FILTERS.map((s) => (
                <TabButton key={s} active={eligibilityStatus === s} onClick={() => setEligibilityStatus(s)}>
                  {s}
                </TabButton>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={handleEligibilityExport}
                disabled={filteredEligibility.length === 0}
              >
                <Download size={15} /> 엑셀 다운로드
              </Button>
            </div>
          </div>
          <p className="mt-2 text-xs text-muted">
            항목별 판정 및 결과 확정은 관리자 홈의 &quot;이수요건 확인 · 검토중&quot;에서 처리합니다. 여기서는
            결과가 확정된(충족/미충족) 내역만 조회할 수 있습니다. 검색·학기·기간·결과 필터를 적용한 상태 그대로
            엑셀로 내려받을 수 있어요.
          </p>
          {dataLoading ? (
            <Card className="mt-3">
              <p className="text-sm text-muted">불러오는 중...</p>
            </Card>
          ) : filteredEligibility.length === 0 ? (
            <Card className="mt-3">
              <p className="text-sm text-muted">처리 내역이 없습니다.</p>
            </Card>
          ) : (
            <div className="mt-3 flex flex-col gap-4">
              {pagedEligibility.map((e) => (
                <Card key={e.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
                    <div>
                      <p className="text-base font-bold text-foreground">
                        {e.studentName} <span className="font-normal text-muted">({e.studentId})</span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone="muted">{e.targetSemester}</Badge>
                        <Badge tone="muted">{e.level}</Badge>
                        <EligibilityStatusBadge status={e.status} />
                      </div>
                      <p className="mt-1.5 text-xs text-muted">
                        {e.processedAt ? new Date(e.processedAt).toLocaleString("ko-KR") : "-"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <InfoField
                      icon={BookOpenCheck}
                      label="이수 교과목 1"
                      detail={
                        <>
                          {e.subjects?.[0] && (
                            <>
                              [{e.subjects[0].program}] {e.subjects[0].subjectName}
                              <span className="block text-xs text-muted">{e.subjects[0].completedYearMonth}</span>
                            </>
                          )}
                          {e.criteria && (
                            <span className="mt-1.5 block">
                              <EligibilityStatusBadge status={e.criteria.subject1} />
                            </span>
                          )}
                        </>
                      }
                    />
                    <InfoField
                      icon={BookOpenCheck}
                      label="이수 교과목 2"
                      detail={
                        <>
                          {e.subjects?.[1] && (
                            <>
                              [{e.subjects[1].program}] {e.subjects[1].subjectName}
                              <span className="block text-xs text-muted">{e.subjects[1].completedYearMonth}</span>
                            </>
                          )}
                          {e.criteria && (
                            <span className="mt-1.5 block">
                              <EligibilityStatusBadge status={e.criteria.subject2} />
                            </span>
                          )}
                        </>
                      }
                    />
                    <InfoField
                      icon={Sparkles}
                      label="몰입형 교과목"
                      detail={
                        <>
                          {e.immersive && (
                            <>
                              [{e.immersive.program}] {e.immersive.subjectName}
                              <span className="block text-xs text-muted">{e.immersive.completedYearMonth}</span>
                            </>
                          )}
                          {e.criteria && (
                            <span className="mt-1.5 block">
                              <EligibilityStatusBadge status={e.criteria.immersive} />
                            </span>
                          )}
                        </>
                      }
                    />
                    <InfoField
                      icon={Users2}
                      label="비교과 프로그램"
                      detail={
                        <>
                          {e.nonCurricularProgram}
                          <span className="block text-xs text-muted">
                            {e.nonCurricularPlanned ? "참여 예정" : e.nonCurricularYearMonth}
                          </span>
                          {e.criteria && (
                            <span className="mt-1.5 block">
                              <EligibilityStatusBadge status={e.criteria.nonCurricular} />
                            </span>
                          )}
                        </>
                      }
                    />
                  </div>

                  {e.note && <p className="mt-3 text-xs text-muted">메모: {e.note}</p>}
                </Card>
              ))}
            </div>
          )}
          {eligibilityTotalPages > 1 && (
            <Card className="mt-3 p-0">
              <Pagination page={eligibilityPage} totalPages={eligibilityTotalPages} onChange={setEligibilityPage} />
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
