"use client";

import { useEffect, useMemo, useState } from "react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Download, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/admin/PageHeader";
import { listApprovedAdvancedApplications } from "@/lib/firestore/advancedApplications";
import { subscribeAdvancedTargetSemesters } from "@/lib/firestore/advancedTargetSemesters";
import { subscribeAdvancedTracks } from "@/lib/firestore/advancedTracks";
import { listAllAdvancedPayments } from "@/lib/firestore/scholarshipPayments";
import { exportAdvancedCompletersExcel, type AdvancedCompleterRow } from "@/lib/excel/advancedCompletersExport";
import type {
  AdvancedApplication,
  AdvancedTargetSemesterOption,
  AdvancedTrack,
  ScholarshipPayment,
} from "@/types/models";

const ALL = "__all__";
const UNKNOWN_TRACK = "__unknown__";

type PayFilter = "all" | "paid" | "unpaid";
const PAY_FILTERS: { value: PayFilter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "paid", label: "지급완료" },
  { value: "unpaid", label: "미지급" },
];

function matchesPay(row: AdvancedCompleterRow, filter: PayFilter): boolean {
  return filter === "all" || (filter === "paid") === (row.paidAt !== null);
}

/**
 * 신청서에는 트랙이 따로 저장되지 않아서, 학생이 고른 이수 교과목 2과목이 어느 트랙의
 * 해당 등급 교과목 목록에 들어 있는지로 트랙을 찾는다(신청 화면도 트랙의 교과목만 고르게 한다).
 * 같은 교과목이 여러 트랙에 걸쳐 있으면 학생 학과로 신청 가능한 트랙을 고르고, 그래도 하나로
 * 정해지지 않으면 알 수 없음(null)으로 둔다.
 */
function inferTrack(app: AdvancedApplication, tracks: AdvancedTrack[]): AdvancedTrack | null {
  const names = app.subjects.map((s) => s.subjectName).filter(Boolean);
  const bySubjects =
    names.length > 0 ? tracks.filter((t) => names.every((n) => t.subjectsByLevel[app.level]?.includes(n))) : [];
  if (bySubjects.length === 1) return bySubjects[0];
  const pool = bySubjects.length > 1 ? bySubjects : tracks;
  const byDept = pool.filter((t) => t.eligibleDepartment === app.department);
  return byDept.length === 1 ? byDept[0] : null;
}

/**
 * 중고급 이수자 명단 — 중고급 이수 장학금을 "지급완료" 처리한 학생과, 이수 신청이
 * 승인됐지만 아직 지급 전인 학생을 신청 학기별로 모아 보여준다. 지급 기록
 * (scholarshipPayments)에는 학과·등급이 없어서 같은 학번·같은 학기의 승인된
 * 신청서(advancedApplications)에서 채운다.
 */
export default function AdminAdvancedCompletersPage() {
  const [payments, setPayments] = useState<ScholarshipPayment[] | null>(null);
  const [approvedApps, setApprovedApps] = useState<AdvancedApplication[]>([]);
  const [semesterOptions, setSemesterOptions] = useState<AdvancedTargetSemesterOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<AdvancedTrack[]>([]);
  const [selected, setSelected] = useState<string>(ALL);
  const [trackFilter, setTrackFilter] = useState<string>(ALL);
  const [payFilter, setPayFilter] = useState<PayFilter>("all");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAllAdvancedPayments(), listApprovedAdvancedApplications()])
      .then(([pays, apps]) => {
        if (cancelled) return;
        setPayments(pays);
        setApprovedApps(apps);
      })
      .catch(() => {
        if (!cancelled) setLoadError("명단을 불러오지 못했습니다. 새로고침해서 다시 시도해주세요.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeAdvancedTargetSemesters(setSemesterOptions);
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeAdvancedTracks(setTracks);
    return () => unsub();
  }, []);

  const rows: AdvancedCompleterRow[] = useMemo(() => {
    if (!payments) return [];
    const appByKey = new Map(approvedApps.map((a) => [`${a.targetSemester}|${a.studentId}`, a]));
    const paidKeys = new Set(payments.map((p) => `${p.semester}|${p.studentId}`));
    const paidRows = payments.map((p): AdvancedCompleterRow => {
      const app = appByKey.get(`${p.semester}|${p.studentId}`);
      return {
        semester: p.semester,
        studentId: p.studentId,
        studentName: p.studentName,
        department: app?.department ?? "",
        track: app ? (inferTrack(app, tracks)?.label ?? "") : "",
        level: app?.level ?? "",
        amount: p.amount,
        paidAt: p.paidAt,
      };
    });
    const unpaidRows = [...appByKey]
      .filter(([key]) => !paidKeys.has(key))
      .map(([, app]): AdvancedCompleterRow => ({
        semester: app.targetSemester,
        studentId: app.studentId,
        studentName: app.studentName,
        department: app.department,
        track: inferTrack(app, tracks)?.label ?? "",
        level: app.level,
        amount: null,
        paidAt: null,
      }));
    return [...paidRows, ...unpaidRows].sort((a, b) => a.studentId.localeCompare(b.studentId));
  }, [payments, approvedApps, tracks]);

  // 트랙 필터 순서는 트랙 관리의 순서를 따르고, 명단에 실제로 있는 트랙만 보여준다.
  const trackLabels = useMemo(() => {
    const present = new Set(rows.map((r) => r.track).filter(Boolean));
    const ordered = tracks.map((t) => t.label).filter((l) => present.has(l));
    return [...new Set(ordered)];
  }, [rows, tracks]);
  const hasUnknownTrack = rows.some((r) => !r.track);

  // 학기 탭 순서는 학기 관리의 "신청 학기" 순서를 따르고, 거기 없는(삭제된) 학기의
  // 기록도 빠지지 않도록 뒤에 붙인다. 이수자가 있는 학기만 탭으로 보여준다.
  const semesters = useMemo(() => {
    const present = new Set(rows.map((r) => r.semester));
    const ordered = semesterOptions.map((s) => s.name).filter((name) => present.has(name));
    const rest = [...present].filter((name) => !ordered.includes(name)).sort();
    return [...ordered, ...rest];
  }, [rows, semesterOptions]);

  const countBySemester = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.semester, (m.get(r.semester) ?? 0) + 1);
    return m;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim();
    return rows.filter(
      (r) =>
        (selected === ALL || r.semester === selected) &&
        matchesPay(r, payFilter) &&
        (trackFilter === ALL || (trackFilter === UNKNOWN_TRACK ? !r.track : r.track === trackFilter)) &&
        (!q || r.studentId.includes(q) || r.studentName.includes(q) || r.department.includes(q))
    );
  }, [rows, selected, payFilter, trackFilter, search]);

  // 지급 상태별 인원은 학기 탭만 반영해서 센다.
  const semesterRows = useMemo(
    () => rows.filter((r) => selected === ALL || r.semester === selected),
    [rows, selected]
  );

  // 트랙별 인원은 학기 탭과 지급 상태만 반영해서 센다 (트랙 필터를 바꿔도 숫자가 그대로 보이게).
  const countByTrack = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of semesterRows) {
      if (!matchesPay(r, payFilter)) continue;
      const key = r.track || UNKNOWN_TRACK;
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    return m;
  }, [semesterRows, payFilter]);

  const midCount = filtered.filter((r) => r.level === "중급").length;
  const highCount = filtered.filter((r) => r.level === "고급").length;

  async function handleExport() {
    setExporting(true);
    try {
      const semesterLabel = selected === ALL ? "전체학기" : selected;
      const payLabel = payFilter === "all" ? "" : payFilter === "paid" ? "_지급완료" : "_미지급";
      await exportAdvancedCompletersExcel(`${semesterLabel}${payLabel}`, filtered);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="중고급 이수자 명단"
        description="중고급 이수 신청이 승인된 학생을 신청 학기별로 보여줍니다. 장학금 지급 전인 학생은 미지급으로 표시됩니다."
        actions={
          <Button variant="outline" size="sm" onClick={handleExport} loading={exporting} disabled={filtered.length === 0}>
            <Download size={15} /> 엑셀 다운로드
          </Button>
        }
      />

      {loadError && <p className="mt-6 text-sm font-medium text-danger">{loadError}</p>}

      {!loadError && payments === null && <TableSkeleton className="mt-6" />}

      {payments !== null && (
        <>
          <div className="mt-6 flex flex-wrap gap-2">
            {[ALL, ...semesters].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSelected(s)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                  selected === s
                    ? "bg-primary text-white"
                    : "border border-border text-muted hover:border-primary hover:text-primary"
                }`}
              >
                {s === ALL ? "전체" : s} ({s === ALL ? rows.length : (countBySemester.get(s) ?? 0)})
              </button>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-muted">장학금</span>
            {PAY_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setPayFilter(f.value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  payFilter === f.value ? "bg-primary-light text-primary-dark" : "text-muted hover:bg-surface"
                }`}
              >
                {f.label} {semesterRows.filter((r) => matchesPay(r, f.value)).length}
              </button>
            ))}
          </div>

          {(trackLabels.length > 0 || hasUnknownTrack) && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-muted">트랙</span>
              {[ALL, ...trackLabels, ...(hasUnknownTrack ? [UNKNOWN_TRACK] : [])].map((t) => {
                const n =
                  t === ALL ? [...countByTrack.values()].reduce((a, b) => a + b, 0) : (countByTrack.get(t) ?? 0);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTrackFilter(t)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      trackFilter === t ? "bg-primary-light text-primary-dark" : "text-muted hover:bg-surface"
                    }`}
                  >
                    {t === ALL ? "전체" : t === UNKNOWN_TRACK ? "트랙 미확인" : t} {n}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">
              총 <b className="text-foreground">{filtered.length}명</b> · 중급 {midCount}명 · 고급 {highCount}명
            </p>
            <div className="relative sm:w-64">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="학번·이름·학과 검색"
                className="pl-9"
              />
            </div>
          </div>

          <Card className="mt-3 overflow-x-auto p-0">
            {filtered.length === 0 ? (
              <p className="p-6 text-sm text-muted">
                {rows.length === 0 ? "아직 중고급 이수 승인된 학생이 없습니다." : "조건에 맞는 학생이 없습니다."}
              </p>
            ) : (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface text-muted">
                    <th className="px-4 py-3 font-semibold">신청 학기</th>
                    <th className="px-4 py-3 font-semibold">학번</th>
                    <th className="px-4 py-3 font-semibold">이름</th>
                    <th className="px-4 py-3 font-semibold">학과</th>
                    <th className="px-4 py-3 font-semibold">트랙</th>
                    <th className="px-4 py-3 font-semibold">등급</th>
                    <th className="px-4 py-3 font-semibold">장학금</th>
                    <th className="px-4 py-3 font-semibold">지급액</th>
                    <th className="px-4 py-3 font-semibold">지급일</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={`${r.semester}_${r.studentId}`} className="border-b border-border last:border-0">
                      <td className="px-4 py-2.5">{r.semester}</td>
                      <td className="px-4 py-2.5">{r.studentId}</td>
                      <td className="px-4 py-2.5 font-semibold">{r.studentName}</td>
                      <td className="px-4 py-2.5">{r.department || "-"}</td>
                      <td className="px-4 py-2.5">
                        {r.track ? (
                          <span className="inline-flex whitespace-nowrap rounded-full bg-primary-light px-2.5 py-1 text-xs font-semibold text-primary-dark">
                            {r.track}
                          </span>
                        ) : (
                          <span className="text-muted">-</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.level ? <Badge tone={r.level === "고급" ? "warning" : "success"}>{r.level}</Badge> : "-"}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={r.paidAt !== null ? "success" : "muted"}>
                          {r.paidAt !== null ? "지급완료" : "미지급"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">{r.amount !== null ? `${r.amount.toLocaleString()}원` : "-"}</td>
                      <td className="px-4 py-2.5 text-muted">
                        {r.paidAt !== null ? new Date(r.paidAt).toLocaleDateString("ko-KR") : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
