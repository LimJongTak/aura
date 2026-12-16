"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, History, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/admin/PageHeader";
import { listAllStudents } from "@/lib/firestore/students";
import { computeSemesterCap, listApprovedMileageApplications } from "@/lib/firestore/mileageApplications";
import { listApprovedAdvancedApplications } from "@/lib/firestore/advancedApplications";
import { getConversionSettings } from "@/lib/firestore/conversionSettings";
import { listSemesters } from "@/lib/firestore/semesters";
import { subscribeAdvancedTargetSemesters } from "@/lib/firestore/advancedTargetSemesters";
import {
  cancelScholarshipPayment,
  listScholarshipPaymentsForStudent,
  recordScholarshipPayments,
  subscribeScholarshipPayments,
  type RecordScholarshipPaymentInput,
} from "@/lib/firestore/scholarshipPayments";
import { exportAdvancedPaymentExcel, exportMileagePaymentExcel } from "@/lib/excel/scholarshipPaymentsExport";
import { exportBankAccountsForPayment } from "@/lib/firestore/bankAccounts";
import { issueCertificates } from "@/lib/firestore/certificates";
import { isPendingImmersiveRecall } from "@/lib/admin/immersiveRecall";
import {
  ADVANCED_SCHOLARSHIP_AMOUNT,
  type AdvancedApplication,
  type AdvancedTargetSemesterOption,
  type ConversionSettings,
  type MileageApplication,
  type ScholarshipPayment,
  type Semester,
  type Student,
} from "@/types/models";

type Tab = "mileage" | "advanced";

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

function formatWon(n: number): string {
  return `${n.toLocaleString("ko-KR")}원`;
}

/** 숫자 입력칸에 1,000 같은 천 단위 콤마를 보여주면서, 값 자체는 숫자로 주고받는다. */
function NumberInput({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
}) {
  return (
    <Input
      type="text"
      inputMode="numeric"
      value={value === 0 ? "" : value.toLocaleString("ko-KR")}
      onChange={(e) => {
        const digits = e.target.value.replace(/[^0-9]/g, "");
        onChange(digits ? Number(digits) : 0);
      }}
      className={className}
    />
  );
}

export default function AdminPaymentsPage() {
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [advancedTargetSemesters, setAdvancedTargetSemesters] = useState<AdvancedTargetSemesterOption[]>([]);
  const [semester, setSemester] = useState("");
  const [tab, setTab] = useState<Tab>("mileage");
  const [historyStudent, setHistoryStudent] = useState<{ studentId: string; studentName: string } | null>(null);

  useEffect(() => {
    listSemesters().then((list) => setSemesters(list));
  }, []);

  useEffect(() => {
    const unsub = subscribeAdvancedTargetSemesters(setAdvancedTargetSemesters);
    return () => unsub();
  }, []);

  const semesterOptions = tab === "mileage" ? semesters : advancedTargetSemesters;

  useEffect(() => {
    setSemester((prev) => {
      if (prev && semesterOptions.some((s) => s.name === prev)) return prev;
      const current = tab === "mileage" ? semesters.find((s) => s.isCurrent) : undefined;
      return current?.name ?? semesterOptions[0]?.name ?? "";
    });
  }, [tab, semesters, advancedTargetSemesters, semesterOptions]);

  return (
    <div>
      <PageHeader
        title="지급 관리"
        description="학기별로 승인된 마일리지·중고급 이수에 대한 장학금 지급을 완료 처리합니다."
      />

      <Card className="mt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-xs font-semibold text-muted">학기</span>
            <Select value={semester} onChange={(e) => setSemester(e.target.value)} className="sm:w-56">
              {semesterOptions.length === 0 && <option value="">등록된 학기가 없습니다</option>}
              {semesterOptions.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex gap-2">
            <TabButton active={tab === "mileage"} onClick={() => setTab("mileage")}>
              마일리지 장학금
            </TabButton>
            <TabButton active={tab === "advanced"} onClick={() => setTab("advanced")}>
              중고급 이수 장학금
            </TabButton>
          </div>
        </div>
      </Card>

      <div className="mt-4">
        {!semester ? (
          <Card>
            <p className="py-6 text-center text-sm text-muted">학기를 먼저 등록해주세요 (학기 관리).</p>
          </Card>
        ) : tab === "mileage" ? (
          <MileageTab
            semester={semester}
            advancedSemesterNames={advancedTargetSemesters.map((s) => s.name)}
            onShowHistory={setHistoryStudent}
          />
        ) : (
          <AdvancedTab semester={semester} onShowHistory={setHistoryStudent} />
        )}
      </div>

      {historyStudent && (
        <PaymentHistoryModal
          studentId={historyStudent.studentId}
          studentName={historyStudent.studentName}
          onClose={() => setHistoryStudent(null)}
        />
      )}
    </div>
  );
}

interface MileageRow {
  student: Student;
  /** 지금 승인된(회수 안 된) 마일리지 합계 */
  approvedMileage: number;
  /** 아직 회수하지 않은 몰입형(부트캠프) 마일리지 중 중고급 이수자 것 — 회수 예정 점수 */
  recallableMileage: number;
  /** 계산 기준 마일리지 — "몰입형 마일리지 회수 적용"이 켜져 있으면 회수 예정 점수를 뺀 값 */
  calcMileage: number;
  cap: number;
  payment?: ScholarshipPayment;
  /** 중고급이수자 마일리지 장학금 중복수혜 불가 — 걸린 중고급 이수 신청 학기들. 없으면 지급 대상. */
  blockedBy?: string[];
}

const DUPLICATE_BLOCK_LABEL = "중고급이수자 마일리지 장학금 중복수혜 불가";

/**
 * 중고급 이수자는 이수한 학기에 마일리지 장학금을 함께 받을 수 없다. 마일리지 장학금은 그 해 2학기에
 * 지급하므로, 같은 해 제1학기 이수자는 받을 수 있고 제2학기 이수자는 그 해 마일리지를 받지 못한다.
 * 그래서 마일리지 학기 이름의 연도(예: "2026년도" → 2026)와 같은 해의 "제2학기" 신청 학기를 기본으로 막는다.
 */
function defaultBlockedAdvancedSemesters(mileageSemester: string, advancedSemesterNames: string[]): string[] {
  const year = mileageSemester.match(/\d{4}/)?.[0];
  if (!year) return [];
  return advancedSemesterNames.filter((name) => name.includes(year) && /(제\s*)?2\s*학기/.test(name));
}

function suggestSuggestedAmount(row: MileageRow, settings: ConversionSettings | null, semester: string): number {
  if (!settings?.isFinalized || settings.appliedSemester !== semester || !settings.conversionRate) return 0;
  return Math.min(Math.round(row.calcMileage * settings.conversionRate), row.cap);
}

function MileageTab({
  semester,
  advancedSemesterNames,
  onShowHistory,
}: {
  semester: string;
  /** 학기 관리의 중고급 이수 "신청 학기" 이름들 (순서대로) */
  advancedSemesterNames: string[];
  onShowHistory: (student: { studentId: string; studentName: string }) => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [approvedApps, setApprovedApps] = useState<MileageApplication[]>([]);
  const [advancedApps, setAdvancedApps] = useState<AdvancedApplication[]>([]);
  const [blockedSemesters, setBlockedSemesters] = useState<Set<string>>(new Set());
  const [settings, setSettings] = useState<ConversionSettings | null>(null);
  const [payments, setPayments] = useState<ScholarshipPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [amountOverrides, setAmountOverrides] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [budgetInput, setBudgetInput] = useState(0);
  const [perPointAmount, setPerPointAmount] = useState(0);
  /** 몰입형 마일리지를 실제로 회수하기 전에, 회수했다고 치고 총 마일리지·점당 금액을 계산해 본다. */
  const [applyImmersiveRecall, setApplyImmersiveRecall] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      listAllStudents(),
      listApprovedMileageApplications(),
      getConversionSettings(),
      listApprovedAdvancedApplications(),
    ]).then(([s, apps, conv, advanced]) => {
      setStudents(s);
      setApprovedApps(apps);
      setSettings(conv);
      setAdvancedApps(advanced);
      setLoading(false);
    });
  }, []);

  // 중복수혜 불가로 막을 중고급 이수 학기 — 마일리지 학기가 바뀌면 기본값(같은 해 제2학기)으로 되돌린다.
  const advancedSemesterKey = advancedSemesterNames.join("|");
  useEffect(() => {
    setBlockedSemesters(new Set(defaultBlockedAdvancedSemesters(semester, advancedSemesterKey ? advancedSemesterKey.split("|") : [])));
  }, [semester, advancedSemesterKey]);

  /** 승인된 중고급 이수 신청이 있는 학기들 (칩으로 보여줄 것) — 학기 관리 순서, 거기 없는 학기는 뒤에. */
  const advancedSemestersInUse = useMemo(() => {
    const present = new Set(advancedApps.map((a) => a.targetSemester));
    const ordered = advancedSemesterNames.filter((n) => present.has(n));
    return [...ordered, ...[...present].filter((n) => !ordered.includes(n)).sort()];
  }, [advancedApps, advancedSemesterNames]);

  function toggleBlockedSemester(name: string) {
    setBlockedSemesters((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  useEffect(() => {
    const unsub = subscribeScholarshipPayments(semester, (list) => setPayments(list.filter((p) => p.type === "mileage")));
    setSelected(new Set());
    setAmountOverrides({});
    setError(null);
    setBudgetInput(0);
    setPerPointAmount(0);
    return () => unsub();
  }, [semester]);

  const rows = useMemo<MileageRow[]>(() => {
    const advancedStudentIds = new Set(advancedApps.map((a) => a.studentId));
    const totals = new Map<string, number>();
    const recallable = new Map<string, number>();
    for (const app of approvedApps) {
      if (app.recalled || app.semester !== semester) continue;
      totals.set(app.studentId, (totals.get(app.studentId) ?? 0) + app.mileage);
      if (isPendingImmersiveRecall(app, advancedStudentIds)) {
        recallable.set(app.studentId, (recallable.get(app.studentId) ?? 0) + app.mileage);
      }
    }
    const paymentByStudent = new Map(payments.map((p) => [p.studentId, p]));
    const blockedByStudent = new Map<string, string[]>();
    for (const a of advancedApps) {
      if (!blockedSemesters.has(a.targetSemester)) continue;
      const list = blockedByStudent.get(a.studentId) ?? [];
      if (!list.includes(a.targetSemester)) list.push(a.targetSemester);
      blockedByStudent.set(a.studentId, list);
    }
    return (
      students
        .filter((s) => (totals.get(s.studentId) ?? 0) > 0)
        .map((student) => {
          const approvedMileage = totals.get(student.studentId) ?? 0;
          const recallableMileage = recallable.get(student.studentId) ?? 0;
          return {
            student,
            approvedMileage,
            recallableMileage,
            calcMileage: applyImmersiveRecall ? approvedMileage - recallableMileage : approvedMileage,
            cap: computeSemesterCap(student),
            payment: paymentByStudent.get(student.studentId),
            blockedBy: blockedByStudent.get(student.studentId),
          };
        })
        // 지급 대상을 먼저, 중복수혜 불가 학생은 맨 아래로
        .sort((a, b) => Number(!!a.blockedBy) - Number(!!b.blockedBy) || b.calcMileage - a.calcMileage)
    );
  }, [students, approvedApps, payments, semester, advancedApps, blockedSemesters, applyImmersiveRecall]);

  /** 지급 대상 가운데 아직 회수하지 않은 몰입형 마일리지가 있는 학생 수와 점수 합 */
  const recallSummary = useMemo(() => {
    const withRecall = rows.filter((r) => !r.blockedBy && r.recallableMileage > 0);
    return { students: withRecall.length, points: withRecall.reduce((sum, r) => sum + r.recallableMileage, 0) };
  }, [rows]);

  /** 실제 지급 대상 (중복수혜 불가 학생 제외) — 계산기·일괄 처리·엑셀은 이 목록만 쓴다. */
  const eligibleRows = useMemo(() => rows.filter((r) => !r.blockedBy), [rows]);
  const blockedRows = useMemo(() => rows.filter((r) => r.blockedBy), [rows]);

  // 중복수혜 불가가 된 학생의 선택은 지운다.
  useEffect(() => {
    setSelected((prev) => {
      const blocked = new Set(blockedRows.map((r) => r.student.studentId));
      const next = new Set([...prev].filter((id) => !blocked.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [blockedRows]);

  function effectiveAmount(row: MileageRow): number {
    if (row.student.studentId in amountOverrides) return amountOverrides[row.student.studentId];
    if (row.payment) return row.payment.amount;
    if (row.blockedBy) return 0;
    return suggestSuggestedAmount(row, settings, semester);
  }

  const totalMileage = useMemo(() => eligibleRows.reduce((sum, r) => sum + r.calcMileage, 0), [eligibleRows]);
  /** 회수 적용 전 총 마일리지 (비교용) */
  const totalApprovedMileage = useMemo(
    () => eligibleRows.reduce((sum, r) => sum + r.approvedMileage, 0),
    [eligibleRows]
  );
  const totalAtPerPointRate = useMemo(
    () => eligibleRows.reduce((sum, r) => sum + Math.min(Math.round(r.calcMileage * perPointAmount), r.cap), 0),
    [eligibleRows, perPointAmount]
  );

  function handleApplyBudget() {
    if (!budgetInput || budgetInput <= 0 || totalMileage <= 0) return;
    setPerPointAmount(Math.floor(budgetInput / totalMileage));
  }

  function handleBulkApplyPerPoint() {
    if (!perPointAmount || perPointAmount <= 0) return;
    const next: Record<string, number> = {};
    for (const row of eligibleRows) {
      next[row.student.studentId] = Math.min(Math.round(row.calcMileage * perPointAmount), row.cap);
    }
    setAmountOverrides((prev) => ({ ...prev, ...next }));
  }

  function handleBulkApplyZero() {
    const next: Record<string, number> = {};
    for (const row of eligibleRows) {
      next[row.student.studentId] = 0;
    }
    setAmountOverrides((prev) => ({ ...prev, ...next }));
  }

  const allSelected = eligibleRows.length > 0 && eligibleRows.every((r) => selected.has(r.student.studentId));

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(eligibleRows.map((r) => r.student.studentId)));
  }

  function toggleOne(studentId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  async function payOne(row: MileageRow) {
    if (row.blockedBy) {
      setError(`${row.student.name} 학생은 ${row.blockedBy.join(", ")} 중고급 이수자라 ${DUPLICATE_BLOCK_LABEL}입니다.`);
      return;
    }
    const amount = effectiveAmount(row);
    if (!amount || amount <= 0) {
      setError(`${row.student.name} 학생의 지급 금액을 입력해주세요.`);
      return;
    }
    if (amount > row.cap) {
      setError(`${row.student.name} 학생의 지급 금액이 학기 한도(${formatWon(row.cap)})를 초과합니다.`);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await recordScholarshipPayments([
        {
          studentId: row.student.studentId,
          studentName: row.student.name,
          semester,
          type: "mileage",
          amount,
        },
      ]);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(row.student.studentId);
        return next;
      });
    } catch {
      setError(`${row.student.name} 학생 지급 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.`);
    } finally {
      setBusy(false);
    }
  }

  async function payBulk() {
    const targets = eligibleRows.filter((r) => selected.has(r.student.studentId));
    if (targets.length === 0) return;
    const missing = targets.filter((r) => !(effectiveAmount(r) > 0));
    if (missing.length > 0) {
      setError(`${missing.map((r) => r.student.name).join(", ")} 학생의 지급 금액을 입력해주세요.`);
      return;
    }
    const overCap = targets.filter((r) => effectiveAmount(r) > r.cap);
    if (overCap.length > 0) {
      setError(`${overCap.map((r) => r.student.name).join(", ")} 학생의 지급 금액이 학기 한도를 초과합니다.`);
      return;
    }
    if (!confirm(`선택한 ${targets.length}명에게 마일리지 장학금 지급완료 처리를 할까요?`)) return;
    setError(null);
    setBusy(true);
    try {
      const inputs: RecordScholarshipPaymentInput[] = targets.map((r) => ({
        studentId: r.student.studentId,
        studentName: r.student.name,
        semester,
        type: "mileage",
        amount: effectiveAmount(r),
      }));
      await recordScholarshipPayments(inputs);
      setSelected(new Set());
    } catch {
      setError("일괄 지급 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(row: MileageRow) {
    if (!row.payment) return;
    if (!confirm(`${row.student.name} 학생의 지급완료 처리를 취소할까요?`)) return;
    setError(null);
    setBusy(true);
    try {
      await cancelScholarshipPayment(row.payment.id);
    } catch {
      setError(`${row.student.name} 학생 지급 취소 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    // 중복수혜 불가 학생은 지급 명단(엑셀)에서 뺀다.
    const targets = selected.size > 0 ? eligibleRows.filter((r) => selected.has(r.student.studentId)) : eligibleRows;
    setExporting(true);
    setError(null);
    try {
      const bankAccounts = await exportBankAccountsForPayment(targets.map((r) => r.student.studentId));
      await exportMileagePaymentExcel(
        semester,
        targets.map((r) => ({
          studentId: r.student.studentId,
          studentName: r.student.name,
          department: r.student.department,
          approvedMileage: r.calcMileage,
          amount: effectiveAmount(r),
          paid: !!r.payment,
          bank: bankAccounts[r.student.studentId],
        }))
      );
    } catch {
      setError("엑셀 내보내기 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-sm font-bold text-foreground">마일리지 계산기</p>
        <p className="mt-1 text-xs text-muted">
          점당 금액을 정하고 &quot;전체 적용&quot;을 누르면, 아래 표의 지급 금액이 모두 &quot;마일리지 × 점당
          금액&quot;(학기 한도 이내)으로 다시 채워집니다. 점당 금액을 바꿔가며 여러 번 눌러 비교해볼 수 있어요.
        </p>
        <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl border border-border px-3 py-2.5">
          <input
            type="checkbox"
            checked={applyImmersiveRecall}
            onChange={(e) => setApplyImmersiveRecall(e.target.checked)}
            className="mt-0.5"
          />
          <span className="text-sm">
            <span className="font-semibold text-foreground">몰입형 마일리지 회수 적용해서 계산</span>
            <span className="mt-0.5 block text-xs text-muted">
              {recallSummary.students > 0
                ? `중고급 이수자 ${recallSummary.students}명의 아직 회수하지 않은 부트캠프 마일리지 ${recallSummary.points.toLocaleString("ko-KR")}점을 빼고 총 마일리지·점당 금액·지급 금액을 계산해요.`
                : "지급 대상 중 아직 회수하지 않은 중고급 이수자의 부트캠프 마일리지가 없어요."}{" "}
              켜고 끈 뒤에는 &quot;전체 적용&quot;을 다시 눌러야 표의 지급 금액이 바뀌어요. 실제 회수는 하지 않아요 —
              회수는 &quot;몰입형 마일리지 회수&quot; 화면에서 해주세요.
            </span>
          </span>
        </label>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">학기 총 예산 (원)</label>
            <div className="flex gap-2">
              <NumberInput value={budgetInput} onChange={setBudgetInput} />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleApplyBudget}
                disabled={totalMileage <= 0}
                className="shrink-0 whitespace-nowrap"
              >
                점당 금액 계산
              </Button>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              총 마일리지 {totalMileage.toLocaleString("ko-KR")}점 기준
              {applyImmersiveRecall && totalApprovedMileage !== totalMileage && (
                <span className="font-semibold text-danger">
                  {" "}
                  (회수 적용 전 {totalApprovedMileage.toLocaleString("ko-KR")}점 · −
                  {(totalApprovedMileage - totalMileage).toLocaleString("ko-KR")}점)
                </span>
              )}
            </p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">점당 금액 (원)</label>
            <div className="flex gap-2">
              <div className="w-36 shrink-0">
                <NumberInput value={perPointAmount} onChange={setPerPointAmount} />
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleBulkApplyPerPoint}
                disabled={perPointAmount <= 0}
                className="shrink-0 whitespace-nowrap"
              >
                전체 적용
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleBulkApplyZero}
                className="shrink-0 whitespace-nowrap"
              >
                0점 적용
              </Button>
            </div>
          </div>
        </div>
        {perPointAmount > 0 && (
          <p className="mt-3 text-sm">
            이 점당 금액 적용 시 총 지급액{" "}
            <span className="font-bold text-primary-dark">{formatWon(totalAtPerPointRate)}</span>
            {budgetInput > 0 && (
              <>
                {" "}
                · 남은 예산{" "}
                <span className={`font-bold ${budgetInput - totalAtPerPointRate < 0 ? "text-danger" : "text-primary-dark"}`}>
                  {formatWon(budgetInput - totalAtPerPointRate)}
                </span>
              </>
            )}
          </p>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <div className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">
            {semester} 기준 승인 마일리지가 있는 학생 {rows.length}명 · 지급 대상 {eligibleRows.length}명
            {blockedRows.length > 0 && <span className="font-semibold text-danger"> · 중복수혜 불가 {blockedRows.length}명</span>}
            {settings?.isFinalized && settings.appliedSemester === semester && settings.conversionRate && (
              <span> · 확정 환산율 1점당 {formatWon(settings.conversionRate)} (금액은 자동으로 미리 채워집니다)</span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              loading={exporting}
              disabled={eligibleRows.length === 0}
            >
              <Download size={15} /> {selected.size > 0 ? `선택한 ${selected.size}명 엑셀 다운로드` : "전체 엑셀 다운로드"}
            </Button>
            {selected.size > 0 && (
              <Button size="sm" onClick={payBulk} loading={busy}>
                선택한 {selected.size}명 일괄 지급완료 처리
              </Button>
            )}
          </div>
        </div>
        {advancedSemestersInUse.length > 0 && (
          <div className="border-b border-border bg-danger-light/30 px-4 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-foreground">중복수혜 불가 · 중고급 이수 학기</span>
              {advancedSemestersInUse.map((name) => {
                const on = blockedSemesters.has(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleBlockedSemester(name)}
                    aria-pressed={on}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      on ? "bg-danger text-white" : "border border-border bg-white text-muted hover:border-danger hover:text-danger"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              켜 둔 학기에 중고급 이수가 승인된 학생은 {semester} 마일리지 장학금을 받을 수 없어 지급 대상·계산기·엑셀에서
              빠집니다. 기본으로 같은 해 제2학기 이수자가 켜져요(제1학기 이수자는 2학기에 마일리지 장학금을 받을 수 있어요).
            </p>
          </div>
        )}
        {error && <p className="border-b border-border px-4 py-2 text-sm font-medium text-danger">{error}</p>}

        {loading ? (
          <p className="p-8 text-center text-sm text-muted">불러오는 중...</p>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">{semester}에 승인된 마일리지가 있는 학생이 없어요.</p>
        ) : (
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-surface text-muted">
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                </th>
                <th className="px-4 py-3 font-semibold">학번</th>
                <th className="px-4 py-3 font-semibold">이름</th>
                <th className="px-4 py-3 text-right font-semibold">승인 마일리지</th>
                <th className="px-4 py-3 text-right font-semibold">학기 한도</th>
                <th className="px-4 py-3 font-semibold">지급 금액</th>
                <th className="px-4 py-3 font-semibold">상태</th>
                <th className="px-4 py-3 font-semibold">처리</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.student.studentId}
                  className={`border-b border-border last:border-0 ${row.blockedBy ? "bg-surface/60 text-muted" : ""}`}
                >
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={selected.has(row.student.studentId)}
                      onChange={() => toggleOne(row.student.studentId)}
                      disabled={!!row.blockedBy}
                      title={row.blockedBy ? DUPLICATE_BLOCK_LABEL : undefined}
                    />
                  </td>
                  <td className="px-4 py-2.5">{row.student.studentId}</td>
                  <td className="px-4 py-2.5 font-semibold">{row.student.name}</td>
                  <td className={`px-4 py-2.5 text-right font-bold ${row.blockedBy ? "" : "text-primary-dark"}`}>
                    {row.calcMileage}점
                    {row.recallableMileage > 0 && (
                      <p className="mt-0.5 whitespace-nowrap text-[11px] font-semibold text-danger">
                        {applyImmersiveRecall
                          ? `회수 적용 −${row.recallableMileage}점 (원래 ${row.approvedMileage}점)`
                          : `몰입형 회수 예정 ${row.recallableMileage}점`}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right text-muted">{formatWon(row.cap)}</td>
                  <td className="px-4 py-2.5">
                    {row.blockedBy && !row.payment ? (
                      <span className="text-xs">지급 안 함</span>
                    ) : (
                      <>
                        <NumberInput
                          value={effectiveAmount(row)}
                          onChange={(n) => setAmountOverrides((prev) => ({ ...prev, [row.student.studentId]: n }))}
                          className={`w-32 ${effectiveAmount(row) > row.cap ? "text-danger" : ""}`}
                        />
                        {effectiveAmount(row) > row.cap && (
                          <p className="mt-1 text-[11px] font-semibold text-danger">한도 초과</p>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {row.blockedBy && (
                        <Badge tone="danger" title={`${row.blockedBy.join(", ")} 중고급 이수자`}>
                          중고급이수자 중복수혜 불가
                        </Badge>
                      )}
                      {row.payment ? (
                        <Badge
                          tone={row.blockedBy ? "warning" : "success"}
                          title={new Date(row.payment.paidAt).toLocaleString("ko-KR")}
                        >
                          {row.blockedBy ? "지급완료됨 · 확인 필요" : "지급완료"} · {formatWon(row.payment.amount)}
                        </Badge>
                      ) : (
                        !row.blockedBy && <Badge tone="muted">미지급</Badge>
                      )}
                    </div>
                    {row.blockedBy && (
                      <p className="mt-1 text-[11px]">{row.blockedBy.join(", ")} 중고급 이수</p>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          onShowHistory({ studentId: row.student.studentId, studentName: row.student.name })
                        }
                        className="text-muted hover:text-primary"
                        title="수혜내역 보기"
                      >
                        <History size={15} />
                      </button>
                      {row.payment ? (
                        <Button variant="outline" size="sm" onClick={() => cancel(row)} disabled={busy}>
                          취소
                        </Button>
                      ) : row.blockedBy ? null : (
                        <Button size="sm" onClick={() => payOne(row)} disabled={busy}>
                          지급완료 처리
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

interface AdvancedRow {
  studentId: string;
  studentName: string;
  levels: string[];
  payment?: ScholarshipPayment;
}

function AdvancedTab({
  semester,
  onShowHistory,
}: {
  semester: string;
  onShowHistory: (student: { studentId: string; studentName: string }) => void;
}) {
  const [apps, setApps] = useState<AdvancedApplication[]>([]);
  const [payments, setPayments] = useState<ScholarshipPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [certNotice, setCertNotice] = useState<string | null>(null);

  /** 지급완료 직후 이수증 자동 발급 — 이수증 관리의 "자동 발급"이 켜져 있을 때만 서버가 발급한다. */
  async function autoIssueCertificates() {
    try {
      const r = await issueCertificates({ auto: true });
      if (r.autoDisabled) return;
      const parts: string[] = [];
      if (r.issued.length > 0) {
        const last = r.issued[r.issued.length - 1].serial;
        parts.push(`이수증 ${r.issued.length}건을 발급했어요 (${r.issued[0].serial}${r.issued.length > 1 ? ` ~ ${last}` : ""}).`);
      }
      if (r.skipped.length > 0) parts.push(`${r.skipped.length}명은 이수증을 발급하지 못했어요 — 이수증 관리에서 확인해주세요.`);
      setCertNotice(parts.length > 0 ? parts.join(" ") : null);
    } catch {
      setCertNotice("이수증 자동 발급에 실패했어요. 이수증 관리에서 다시 발급해주세요.");
    }
  }

  useEffect(() => {
    setLoading(true);
    listApprovedAdvancedApplications().then((list) => {
      setApps(list);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const unsub = subscribeScholarshipPayments(semester, (list) => setPayments(list.filter((p) => p.type === "advanced")));
    setSelected(new Set());
    return () => unsub();
  }, [semester]);

  const rows = useMemo<AdvancedRow[]>(() => {
    const paymentByStudent = new Map(payments.map((p) => [p.studentId, p]));
    const byStudent = new Map<string, AdvancedRow>();
    for (const app of apps) {
      if (app.targetSemester !== semester) continue;
      const existing = byStudent.get(app.studentId);
      if (existing) {
        if (!existing.levels.includes(app.level)) existing.levels.push(app.level);
      } else {
        byStudent.set(app.studentId, {
          studentId: app.studentId,
          studentName: app.studentName,
          levels: [app.level],
          payment: paymentByStudent.get(app.studentId),
        });
      }
    }
    return Array.from(byStudent.values()).sort((a, b) => a.studentName.localeCompare(b.studentName));
  }, [apps, payments, semester]);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.studentId));

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.studentId)));
  }

  function toggleOne(studentId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  async function payOne(row: AdvancedRow) {
    setPaymentError(null);
    setBusy(true);
    try {
      await recordScholarshipPayments([
        {
          studentId: row.studentId,
          studentName: row.studentName,
          semester,
          type: "advanced",
          amount: ADVANCED_SCHOLARSHIP_AMOUNT,
        },
      ]);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(row.studentId);
        return next;
      });
      await autoIssueCertificates();
    } catch {
      setPaymentError(`${row.studentName} 학생 지급 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.`);
    } finally {
      setBusy(false);
    }
  }

  async function payBulk() {
    const targets = rows.filter((r) => selected.has(r.studentId));
    if (targets.length === 0) return;
    if (
      !confirm(
        `선택한 ${targets.length}명에게 중고급 이수 장학금 ${formatWon(ADVANCED_SCHOLARSHIP_AMOUNT)}씩 지급완료 처리를 할까요?`
      )
    )
      return;
    setPaymentError(null);
    setBusy(true);
    try {
      const inputs: RecordScholarshipPaymentInput[] = targets.map((r) => ({
        studentId: r.studentId,
        studentName: r.studentName,
        semester,
        type: "advanced",
        amount: ADVANCED_SCHOLARSHIP_AMOUNT,
      }));
      await recordScholarshipPayments(inputs);
      setSelected(new Set());
      await autoIssueCertificates();
    } catch {
      setPaymentError("일괄 지급 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(row: AdvancedRow) {
    if (!row.payment) return;
    if (!confirm(`${row.studentName} 학생의 지급완료 처리를 취소할까요?`)) return;
    setPaymentError(null);
    setBusy(true);
    try {
      await cancelScholarshipPayment(row.payment.id);
    } catch {
      setPaymentError(`${row.studentName} 학생 지급 취소 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    const targets = selected.size > 0 ? rows.filter((r) => selected.has(r.studentId)) : rows;
    setExporting(true);
    setExportError(null);
    try {
      const bankAccounts = await exportBankAccountsForPayment(targets.map((r) => r.studentId));
      await exportAdvancedPaymentExcel(
        semester,
        targets.map((r) => ({
          studentId: r.studentId,
          studentName: r.studentName,
          levels: r.levels.join(" · "),
          amount: ADVANCED_SCHOLARSHIP_AMOUNT,
          paid: !!r.payment,
          bank: bankAccounts[r.studentId],
        }))
      );
    } catch {
      setExportError("엑셀 내보내기 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setExporting(false);
    }
  }

  const totalPayout = rows.length * ADVANCED_SCHOLARSHIP_AMOUNT;
  const selectedPayout = selected.size * ADVANCED_SCHOLARSHIP_AMOUNT;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-sm">
          전체 지급 대상 {rows.length}명 · 총 지급 금액{" "}
          <span className="font-bold text-primary-dark">{formatWon(totalPayout)}</span>
          {selected.size > 0 && (
            <>
              {" "}
              · 선택한 {selected.size}명{" "}
              <span className="font-bold text-primary-dark">{formatWon(selectedPayout)}</span>
            </>
          )}
        </p>
      </Card>

      <Card className="overflow-x-auto p-0">
        <div className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">
            {semester} 기준 승인된 중고급 이수 신청 학생 {rows.length}명 · 1인당{" "}
            {formatWon(ADVANCED_SCHOLARSHIP_AMOUNT)} 고정
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExport} loading={exporting} disabled={rows.length === 0}>
              <Download size={15} /> {selected.size > 0 ? `선택한 ${selected.size}명 엑셀 다운로드` : "전체 엑셀 다운로드"}
            </Button>
            {selected.size > 0 && (
              <Button size="sm" onClick={payBulk} loading={busy}>
                선택한 {selected.size}명 일괄 지급완료 처리
              </Button>
            )}
          </div>
        </div>
        {exportError && <p className="border-b border-border px-4 py-2 text-sm font-medium text-danger">{exportError}</p>}
        {certNotice && (
          <p className="border-b border-border bg-primary-light/50 px-4 py-2 text-sm font-medium text-primary-dark">
            {certNotice}
          </p>
        )}
        {paymentError && (
          <p className="border-b border-border px-4 py-2 text-sm font-medium text-danger">{paymentError}</p>
        )}

        {loading ? (
          <p className="p-8 text-center text-sm text-muted">불러오는 중...</p>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">{semester}에 승인된 중고급 이수 신청이 없어요.</p>
        ) : (
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-surface text-muted">
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                </th>
                <th className="px-4 py-3 font-semibold">학번</th>
                <th className="px-4 py-3 font-semibold">이름</th>
                <th className="px-4 py-3 font-semibold">등급</th>
                <th className="px-4 py-3 text-right font-semibold">지급 금액</th>
                <th className="px-4 py-3 font-semibold">상태</th>
                <th className="px-4 py-3 font-semibold">처리</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.studentId} className="border-b border-border last:border-0">
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={selected.has(row.studentId)}
                      onChange={() => toggleOne(row.studentId)}
                    />
                  </td>
                  <td className="px-4 py-2.5">{row.studentId}</td>
                  <td className="px-4 py-2.5 font-semibold">{row.studentName}</td>
                  <td className="px-4 py-2.5">{row.levels.join(" · ")}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-primary-dark">
                    {formatWon(ADVANCED_SCHOLARSHIP_AMOUNT)}
                  </td>
                  <td className="px-4 py-2.5">
                    {row.payment ? (
                      <Badge tone="success" title={new Date(row.payment.paidAt).toLocaleString("ko-KR")}>
                        지급완료
                      </Badge>
                    ) : (
                      <Badge tone="muted">미지급</Badge>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onShowHistory({ studentId: row.studentId, studentName: row.studentName })}
                        className="text-muted hover:text-primary"
                        title="수혜내역 보기"
                      >
                        <History size={15} />
                      </button>
                      {row.payment ? (
                        <Button variant="outline" size="sm" onClick={() => cancel(row)} disabled={busy}>
                          취소
                        </Button>
                      ) : (
                        <Button size="sm" onClick={() => payOne(row)} disabled={busy}>
                          지급완료 처리
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

const PAYMENT_TYPE_LABEL: Record<"mileage" | "advanced", string> = {
  mileage: "마일리지 장학금",
  advanced: "중고급 이수 장학금",
};

function PaymentHistoryModal({
  studentId,
  studentName,
  onClose,
}: {
  studentId: string;
  studentName: string;
  onClose: () => void;
}) {
  const [payments, setPayments] = useState<ScholarshipPayment[] | null>(null);

  useEffect(() => {
    listScholarshipPaymentsForStudent(studentId).then(setPayments);
  }, [studentId]);

  const total = payments?.reduce((sum, p) => sum + p.amount, 0) ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground">
            {studentName} <span className="text-sm font-normal text-muted">({studentId}) 수혜내역</span>
          </h2>
          <button onClick={onClose} className="text-muted hover:text-foreground">
            <X size={18} />
          </button>
        </div>

        {payments === null ? (
          <p className="mt-6 py-6 text-center text-sm text-muted">불러오는 중...</p>
        ) : payments.length === 0 ? (
          <p className="mt-6 py-6 text-center text-sm text-muted">지급 완료된 장학금이 없어요.</p>
        ) : (
          <>
            <p className="mt-4 text-sm text-muted">
              누적 지급액 <span className="font-bold text-primary-dark">{formatWon(total)}</span>
            </p>
            <ul className="mt-3 flex flex-col gap-2">
              {payments.map((p) => (
                <li key={p.id} className="rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground">{p.semester}</span>
                    <span className="font-bold text-primary-dark">{formatWon(p.amount)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted">
                    <span>{PAYMENT_TYPE_LABEL[p.type]}</span>
                    <span>{new Date(p.paidAt).toLocaleDateString("ko-KR")}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
