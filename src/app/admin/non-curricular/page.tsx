"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Search } from "lucide-react";
import {
  listNonCurricularParticipations,
  type NonCurricularParticipation,
} from "@/lib/firestore/programs";
import { exportNonCurricularExcel } from "@/lib/excel/nonCurricularExport";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { PageSpinner } from "@/components/ui/PageSpinner";
import { PageHeader } from "@/components/admin/PageHeader";

interface StudentRow {
  studentId: string;
  studentName: string;
  department: string;
  items: NonCurricularParticipation[];
}

function yearMonthDay(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

/** 관리자 — 비교과 인정 프로그램에 참여해 지급완료까지 처리된 학생 명단. */
export default function AdminNonCurricularPage() {
  const [list, setList] = useState<NonCurricularParticipation[] | null>(null);
  const [error, setError] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [programId, setProgramId] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    listNonCurricularParticipations()
      .then(setList)
      .catch(() => setError(true));
  }, []);

  // 프로그램 필터 보기 — 참여 기록이 있는 비교과 프로그램만, 참여자 많은 순
  const programs = useMemo(() => {
    const map = new Map<string, { id: string; title: string; count: number }>();
    for (const p of list ?? []) {
      const e = map.get(p.programId) ?? { id: p.programId, title: p.programTitle, count: 0 };
      e.count++;
      map.set(p.programId, e);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [list]);

  const students = useMemo<StudentRow[]>(() => {
    const kw = keyword.trim();
    const map = new Map<string, StudentRow>();
    for (const p of list ?? []) {
      if (programId && p.programId !== programId) continue;
      const row = map.get(p.studentId) ?? {
        studentId: p.studentId,
        studentName: p.studentName,
        department: p.department,
        items: [],
      };
      row.items.push(p);
      map.set(p.studentId, row);
    }
    return [...map.values()]
      .filter((s) => !kw || s.studentName.includes(kw) || s.studentId.includes(kw))
      .sort((a, b) => a.studentName.localeCompare(b.studentName, "ko") || a.studentId.localeCompare(b.studentId));
  }, [list, keyword, programId]);

  async function handleExport() {
    setExporting(true);
    try {
      await exportNonCurricularExcel(students);
    } catch {
      alert("엑셀 파일을 만들지 못했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      setExporting(false);
    }
  }

  if (error) {
    return (
      <div>
        <PageHeader title="비교과 참여자" />
        <p className="py-10 text-center text-sm text-danger">명단을 불러오지 못했어요. 새로고침해 주세요.</p>
      </div>
    );
  }
  if (!list) return <PageSpinner />;

  const totalStudents = new Set(list.map((p) => p.studentId)).size;

  return (
    <div>
      <PageHeader
        title="비교과 참여자"
        description={
          <>
            프로그램 관리에서 &ldquo;비교과 프로그램으로 인정&rdquo;이 체크된 프로그램에 참여해 <b>지급완료</b>까지 처리된
            학생이에요. 신청·확정·반려·미지급 상태는 포함하지 않아요.
          </>
        }
        actions={
          <Button size="sm" variant="outline" loading={exporting} disabled={students.length === 0} onClick={handleExport}>
            <Download size={16} /> 엑셀 다운로드
          </Button>
        }
      />

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted">참여 학생</p>
          <p className="mt-1 text-2xl font-extrabold">{totalStudents}명</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted">참여 기록</p>
          <p className="mt-1 text-2xl font-extrabold">{list.length}건</p>
        </Card>
        <Card className="p-4 max-sm:col-span-2">
          <p className="text-xs font-semibold text-muted">비교과 프로그램(참여 기록 있음)</p>
          <p className="mt-1 text-2xl font-extrabold">{programs.length}개</p>
        </Card>
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <div className="relative sm:w-72">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="이름 또는 학번 검색"
            className="pl-9"
          />
        </div>
        <Select value={programId} onChange={(e) => setProgramId(e.target.value)} className="sm:w-96">
          <option value="">전체 비교과 프로그램</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} ({p.count}명)
            </option>
          ))}
        </Select>
      </div>

      <p className="mt-4 text-xs text-muted">{students.length}명 표시</p>
      <Card className="mt-2 overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface text-xs text-muted">
              <th className="px-4 py-3 font-semibold">학번</th>
              <th className="px-4 py-3 font-semibold">이름</th>
              <th className="px-4 py-3 font-semibold">학과</th>
              <th className="px-4 py-3 text-center font-semibold">참여</th>
              <th className="px-4 py-3 font-semibold">참여 프로그램 (진행 종료일)</th>
            </tr>
          </thead>
          <tbody>
            {students.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">
                  {list.length === 0 ? "아직 비교과 참여 기록이 없어요." : "검색 결과가 없어요."}
                </td>
              </tr>
            ) : (
              students.map((s) => (
                <tr key={s.studentId} className="border-b border-border/70 align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3">
                    <Link href={`/admin/students/${s.studentId}`} className="font-semibold text-primary hover:underline">
                      {s.studentId}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold">{s.studentName}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{s.department}</td>
                  <td className="px-4 py-3 text-center font-bold">{s.items.length}</td>
                  <td className="px-4 py-3">
                    <ul className="flex flex-col gap-1">
                      {s.items.map((p) => (
                        <li key={p.applicationId} className="text-xs leading-snug">
                          <Link href={`/admin/programs/${p.programId}`} className="hover:text-primary hover:underline">
                            {p.programTitle}
                            {p.multiSession && ` (${p.sessionRound}회차)`}
                          </Link>
                          <span className="ml-1.5 text-muted">{yearMonthDay(p.runEnd)}</span>
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
