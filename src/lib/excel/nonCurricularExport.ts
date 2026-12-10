/** 비교과 참여자 명단(관리자 > 비교과 참여자)을 엑셀로 내보내는 헬퍼. xlsx는 호출 시점에만 동적 import한다. */

import type { NonCurricularParticipation } from "@/lib/firestore/programs";
import { sanitizeRow } from "./sanitizeCell";

function formatDate(ms?: number): string {
  return ms ? new Date(ms).toLocaleDateString("ko-KR") : "";
}

export async function exportNonCurricularExcel(
  students: { studentId: string; studentName: string; department: string; items: NonCurricularParticipation[] }[]
): Promise<void> {
  const XLSX = await import("xlsx");

  // 시트 1: 학생별 한 줄
  const summary = [
    ["학번", "이름", "학과", "참여 프로그램 수", "참여 프로그램"],
    ...students.map((s) =>
      sanitizeRow([
        s.studentId,
        s.studentName,
        s.department,
        s.items.length,
        s.items.map((p) => p.programTitle + (p.multiSession ? ` (${p.sessionRound}회차)` : "")).join(", "),
      ])
    ),
  ];
  // 시트 2: 참여 기록 한 건당 한 줄
  const detail = [
    ["학번", "이름", "학과", "프로그램", "회차", "진행 종료일", "지급완료 처리일"],
    ...students.flatMap((s) =>
      s.items.map((p) =>
        sanitizeRow([
          s.studentId,
          s.studentName,
          s.department,
          p.programTitle,
          p.sessionRound,
          formatDate(p.runEnd),
          formatDate(p.processedAt),
        ])
      )
    ),
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(summary);
  ws1["!cols"] = [14, 10, 20, 14, 80].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws1, "학생별");
  const ws2 = XLSX.utils.aoa_to_sheet(detail);
  ws2["!cols"] = [14, 10, 20, 50, 6, 14, 14].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws2, "참여 기록");
  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `비교과참여자_${today}.xlsx`);
}
