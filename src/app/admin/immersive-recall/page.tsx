"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Timestamp } from "firebase/firestore";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/admin/PageHeader";
import { RecallReasonModal } from "@/components/admin/RecallReasonModal";
import { listApprovedAdvancedApplications } from "@/lib/firestore/advancedApplications";
import {
  cancelMileageRecall,
  listApprovedMileageApplications,
  recallMileageApplications,
} from "@/lib/firestore/mileageApplications";
import { listAllAdvancedPayments } from "@/lib/firestore/scholarshipPayments";
import { cn } from "@/lib/utils/cn";
import type { AdvancedApplication, MileageApplication, ScholarshipPayment } from "@/types/models";

/**
 * 몰입형(클라우드 기업 부트캠프) 마일리지는 사업단이 "2026 여름학기 네이버클라우드 부트캠프"처럼
 * "{연도} {여름|겨울}학기 … 부트캠프" 이름으로 일괄지급한다. 같은 부트캠프가 중고급 이수의 몰입형
 * 교과목으로도 인정되므로, 중고급 이수 장학금을 받는 학생은 이 마일리지를 회수해야 한다.
 * (해커톤처럼 이름에 "부트캠프사업단"이 들어간 다른 활동은 이 패턴에 걸리지 않는다.)
 */
const IMMERSIVE_ACTIVITY_PATTERN = /^\d{4}\s*(여름|겨울)\s*학기\s.*부트캠프\s*\d*$/;

const DEFAULT_RECALL_REASON = "중고급 이수장학금 수혜로 몰입형(부트캠프) 마일리지 중복 인정 불가";

const ALL = "__all__";

type View = "pending" | "recalled" | "all";

const VIEWS: { id: View; label: string }[] = [
  { id: "pending", label: "회수 대상" },
  { id: "recalled", label: "회수 완료" },
  { id: "all", label: "전체" },
];

interface Row {
  app: MileageApplication;
  /** 이 학생의 승인된 중고급 이수 신청 (학기 순) */
  advanced: AdvancedApplication[];
  /** 이 학생의 중고급 이수 장학금 지급 기록 */
  payments: ScholarshipPayment[];
}

function toMillis(v: unknown): number | undefined {
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v === "number") return v;
  return undefined;
}

/**
 * 몰입형 마일리지 회수 — 부트캠프 마일리지를 받은 학생 가운데 중고급 이수 신청이 승인된(=중고급 이수
 * 장학금 수혜) 학생만 골라 보여주고, 골라서 회수하거나 회수를 취소할 수 있게 한다. 회수는 학생 상세의
 * 회수와 같은 방식(recalled 플래그)이라 승인 이력은 남고 합계·지급 관리에서만 빠진다.
 */
export default function AdminImmersiveRecallPage() {
  const [mileageApps, setMileageApps] = useState<MileageApplication[] | null>(null);
  const [advancedApps, setAdvancedApps] = useState<AdvancedApplication[]>([]);
  const [payments, setPayments] = useState<ScholarshipPayment[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [excludedActivities, setExcludedActivities] = useState<Set<string>>(new Set());
  const [semesterFilter, setSemesterFilter] = useState<string>(ALL);
  const [view, setView] = useState<View>("pending");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [recalling, setRecalling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [mileage, advanced, pays] = await Promise.all([
        listApprovedMileageApplications(),
        listApprovedAdvancedApplications(),
        listAllAdvancedPayments(),
      ]);
      setMileageApps(
        mileage
          .filter((a) => IMMERSIVE_ACTIVITY_PATTERN.test(a.activityName.trim()))
          .map((a) => ({ ...a, recalledAt: toMillis(a.recalledAt) }))
      );
      setAdvancedApps(advanced);
      setPayments(pays);
      setLoadError(null);
    } catch {
      setLoadError("목록을 불러오지 못했습니다. 새로고침해서 다시 시도해주세요.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 몰입형 마일리지 활동명별 지급 건수 — 칩으로 켜고 끈다. */
  const activityNames = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of mileageApps ?? []) m.set(a.activityName, (m.get(a.activityName) ?? 0) + 1);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [mileageApps]);

  const advancedByStudent = useMemo(() => {
    const m = new Map<string, AdvancedApplication[]>();
    for (const a of advancedApps) m.set(a.studentId, [...(m.get(a.studentId) ?? []), a]);
    for (const list of m.values()) list.sort((a, b) => a.targetSemester.localeCompare(b.targetSemester));
    return m;
  }, [advancedApps]);

  const paymentsByStudent = useMemo(() => {
    const m = new Map<string, ScholarshipPayment[]>();
    for (const p of payments) m.set(p.studentId, [...(m.get(p.studentId) ?? []), p]);
    return m;
  }, [payments]);

  /** 켜 둔 활동의 몰입형 마일리지 가운데 중고급 이수자 것만. */
  const rows: Row[] = useMemo(() => {
    return (mileageApps ?? [])
      .filter((a) => !excludedActivities.has(a.activityName) && advancedByStudent.has(a.studentId))
      .map((app) => ({
        app,
        advanced: advancedByStudent.get(app.studentId) ?? [],
        payments: paymentsByStudent.get(app.studentId) ?? [],
      }))
      .sort((a, b) => a.app.studentId.localeCompare(b.app.studentId) || a.app.activityName.localeCompare(b.app.activityName));
  }, [mileageApps, excludedActivities, advancedByStudent, paymentsByStudent]);

  /** 몰입형 마일리지는 받았지만 중고급 이수자가 아니어서 회수 대상이 아닌 학생 수 (참고용). */
  const nonRecipientCount = useMemo(() => {
    const ids = new Set(
      (mileageApps ?? [])
        .filter((a) => !excludedActivities.has(a.activityName) && !advancedByStudent.has(a.studentId))
        .map((a) => a.studentId)
    );
    return ids.size;
  }, [mileageApps, excludedActivities, advancedByStudent]);

  const advancedSemesters = useMemo(
    () => [...new Set(rows.flatMap((r) => r.advanced.map((a) => a.targetSemester)))].sort(),
    [rows]
  );

  const semesterRows = useMemo(
    () =>
      semesterFilter === ALL ? rows : rows.filter((r) => r.advanced.some((a) => a.targetSemester === semesterFilter)),
    [rows, semesterFilter]
  );

  const counts = useMemo(
    () => ({
      pending: semesterRows.filter((r) => !r.app.recalled).length,
      recalled: semesterRows.filter((r) => r.app.recalled).length,
      all: semesterRows.length,
    }),
    [semesterRows]
  );

  const filtered = useMemo(() => {
    const q = search.trim();
    return semesterRows.filter(
      (r) =>
        (view === "all" || (view === "recalled" ? r.app.recalled : !r.app.recalled)) &&
        (!q || r.app.studentId.includes(q) || r.app.studentName.includes(q))
    );
  }, [semesterRows, view, search]);

  // 화면 조건이 바뀌면 보이지 않게 된 선택은 지운다.
  useEffect(() => {
    const visible = new Set(filtered.map((r) => r.app.id));
    setSelectedIds((prev) => {
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filtered]);

  const selectedRows = filtered.filter((r) => selectedIds.has(r.app.id));
  const selectedToRecall = selectedRows.filter((r) => !r.app.recalled).map((r) => r.app.id);
  const selectedToCancel = selectedRows.filter((r) => r.app.recalled).map((r) => r.app.id);
  const allSelected = filtered.length > 0 && filtered.every((r) => selectedIds.has(r.app.id));

  const pendingStudents = new Set(semesterRows.filter((r) => !r.app.recalled).map((r) => r.app.studentId)).size;
  const pendingPoints = semesterRows.filter((r) => !r.app.recalled).reduce((sum, r) => sum + r.app.mileage, 0);

  function toggleActivity(name: string) {
    setExcludedActivities((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds(allSelected ? new Set() : new Set(filtered.map((r) => r.app.id)));
  }

  async function handleRecall(reason: string) {
    setBusy(true);
    setActionError(null);
    try {
      await recallMileageApplications(selectedToRecall, reason);
      setRecalling(false);
      setSelectedIds(new Set());
      await load();
    } catch {
      setActionError("회수하지 못했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelRecall() {
    if (!window.confirm(`선택한 ${selectedToCancel.length}건의 회수를 취소할까요? 다시 승인 마일리지 합계에 들어갑니다.`)) {
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await cancelMileageRecall(selectedToCancel);
      setSelectedIds(new Set());
      await load();
    } catch {
      setActionError("회수를 취소하지 못했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="몰입형 마일리지 회수"
        description="부트캠프(몰입형) 마일리지를 받은 학생 중 중고급 이수 신청이 승인된 학생만 모아 보여줍니다. 골라서 회수하거나 회수를 취소할 수 있어요."
      />

      {loadError && <p className="mt-6 text-sm font-medium text-danger">{loadError}</p>}

      {!loadError && mileageApps === null && <p className="py-10 text-center text-sm text-muted">불러오는 중...</p>}

      {mileageApps !== null && (
        <>
          {/* 대상 마일리지 */}
          <div className="mt-6 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-muted">대상 마일리지</span>
            {activityNames.length === 0 && <span className="text-xs text-muted">지급된 몰입형 마일리지가 없습니다.</span>}
            {activityNames.map(([name, n]) => {
              const on = !excludedActivities.has(name);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => toggleActivity(name)}
                  aria-pressed={on}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold transition",
                    on ? "bg-primary-light text-primary-dark" : "border border-border text-muted line-through hover:bg-surface"
                  )}
                >
                  {name} · {n}건
                </button>
              );
            })}
          </div>

          {/* 중고급 이수 신청 학기 */}
          {advancedSemesters.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-muted">중고급 이수 학기</span>
              {[ALL, ...advancedSemesters].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSemesterFilter(s)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold transition",
                    semesterFilter === s ? "bg-primary-light text-primary-dark" : "text-muted hover:bg-surface"
                  )}
                >
                  {s === ALL ? "전체" : s}
                </button>
              ))}
            </div>
          )}

          {/* 요약 */}
          <Card className="mt-4 flex flex-col gap-1 p-4 text-sm">
            <p>
              회수 대상 <b className="text-danger">{pendingStudents}명 · {counts.pending}건 · {pendingPoints}점</b>
              <span className="text-muted"> · 회수 완료 {counts.recalled}건</span>
            </p>
            <p className="text-xs text-muted">
              몰입형 마일리지를 받았지만 중고급 이수 승인 기록이 없는 학생 {nonRecipientCount}명은 회수 대상이 아니라
              목록에서 뺐어요.
            </p>
          </Card>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setView(v.id)}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                    view === v.id ? "bg-primary text-white" : "border border-border text-muted hover:border-primary hover:text-primary"
                  )}
                >
                  {v.label} ({counts[v.id]})
                </button>
              ))}
            </div>
            <div className="relative sm:w-64">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="학번·이름 검색" className="pl-9" />
            </div>
          </div>

          {selectedRows.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-surface px-4 py-2.5 text-sm">
              <span className="font-semibold">{selectedRows.length}건 선택</span>
              {selectedToRecall.length > 0 && (
                <Button size="sm" variant="danger" loading={busy} onClick={() => setRecalling(true)}>
                  {selectedToRecall.length}건 회수
                </Button>
              )}
              {selectedToCancel.length > 0 && (
                <Button size="sm" variant="outline" loading={busy} onClick={handleCancelRecall}>
                  {selectedToCancel.length}건 회수 취소
                </Button>
              )}
            </div>
          )}
          {actionError && <p className="mt-2 text-sm font-medium text-danger">{actionError}</p>}

          <Card className="mt-3 overflow-x-auto p-0">
            {filtered.length === 0 ? (
              <p className="p-6 text-sm text-muted">
                {view === "pending" && counts.all > 0 ? "회수할 건이 남아 있지 않습니다." : "조건에 맞는 건이 없습니다."}
              </p>
            ) : (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface text-muted">
                    <th className="w-10 px-4 py-3">
                      <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label="전체 선택" />
                    </th>
                    <th className="px-4 py-3 font-semibold">학번</th>
                    <th className="px-4 py-3 font-semibold">이름</th>
                    <th className="px-4 py-3 font-semibold">몰입형 마일리지</th>
                    <th className="px-4 py-3 font-semibold">점수</th>
                    <th className="px-4 py-3 font-semibold">중고급 이수</th>
                    <th className="px-4 py-3 font-semibold">이수장학금</th>
                    <th className="px-4 py-3 font-semibold">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(({ app, advanced, payments: pays }) => (
                    <tr key={app.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(app.id)}
                          onChange={() => toggleSelect(app.id)}
                          aria-label={`${app.studentName} ${app.activityName} 선택`}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={`/admin/students/${app.studentId}`} className="text-primary hover:underline">
                          {app.studentId}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-semibold">{app.studentName}</td>
                      <td className="px-4 py-2.5">
                        {app.activityName}
                        {app.semester && <span className="ml-1 text-xs text-muted">({app.semester})</span>}
                      </td>
                      <td className="px-4 py-2.5">{app.mileage}점</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-col gap-1">
                          {advanced.map((a) => (
                            <span key={a.id} className="whitespace-nowrap">
                              {a.targetSemester}{" "}
                              <Badge tone={a.level === "고급" ? "warning" : "success"}>{a.level}</Badge>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {pays.length > 0 ? (
                          <div className="flex flex-col gap-1">
                            {pays.map((p) => (
                              <span key={p.id} className="whitespace-nowrap">
                                <Badge tone="success">지급완료</Badge>{" "}
                                <span className="text-xs text-muted">{p.semester}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <Badge tone="muted">지급 전</Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {app.recalled ? (
                          <Badge
                            tone="danger"
                            title={[
                              app.recalledAt ? new Date(app.recalledAt).toLocaleString("ko-KR") : null,
                              app.recallReason,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          >
                            회수됨
                          </Badge>
                        ) : (
                          <Badge tone="warning">회수 대상</Badge>
                        )}
                        {app.paid && (
                          <span className="ml-1">
                            <Badge tone="danger" title="이 마일리지는 이미 마일리지 장학금으로 지급완료 처리됐어요.">
                              마일리지 지급됨
                            </Badge>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}

      {recalling && (
        <RecallReasonModal
          count={selectedToRecall.length}
          busy={busy}
          defaultReason={DEFAULT_RECALL_REASON}
          onClose={() => setRecalling(false)}
          onConfirm={handleRecall}
        />
      )}
    </div>
  );
}
