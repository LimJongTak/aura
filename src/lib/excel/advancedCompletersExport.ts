/** 중고급 이수자 명단(이수 승인 기준, 미지급 포함)을 엑셀로 내보내는 헬퍼. xlsx 패키지는 번들
 *  크기가 커서 호출 시점에만 동적 import한다. */

import { sanitizeRow } from "./sanitizeCell";

export interface AdvancedCompleterRow {
  semester: string;
  studentId: string;
  studentName: string;
  department: string;
  /** 이수 트랙(코어 AI 이매지니어 등) — 알 수 없으면 빈 문자열 */
  track: string;
  level: string;
  /** 이수 승인됐지만 장학금 지급 전이면 amount·paidAt 모두 null */
  amount: number | null;
  paidAt: number | null;
}

const HEADERS = ["신청 학기", "학번", "이름", "학과", "트랙", "등급", "장학금", "지급액", "지급일"] as const;
const COL_WIDTHS = [16, 14, 10, 20, 22, 8, 10, 12, 12];

export async function exportAdvancedCompletersExcel(label: string, rows: AdvancedCompleterRow[]): Promise<void> {
  const XLSX = await import("xlsx");
  const body = rows.map((r) => [
    r.semester,
    r.studentId,
    r.studentName,
    r.department,
    r.track,
    r.level,
    r.paidAt !== null ? "지급완료" : "미지급",
    r.amount ?? "",
    r.paidAt !== null ? new Date(r.paidAt).toLocaleDateString("ko-KR") : "",
  ]);
  const ws = XLSX.utils.aoa_to_sheet([[...HEADERS], ...body.map(sanitizeRow)]);
  ws["!cols"] = COL_WIDTHS.map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "중고급 이수자 명단");
  XLSX.writeFile(wb, `${label}_중고급이수자명단.xlsx`);
}
