// 이수증 발급·내려받기에 쓰는 순수 함수 모음 — Firestore·Storage를 건드리지 않아 node --test로 바로 확인할 수 있다.
import * as crypto from "node:crypto";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import subsetFont from "subset-font";

// ─── 설정 ────────────────────────────────────────────────────────────────────

export type CertificateLimitPeriod = "day" | "week" | "month" | "total" | "none";

export interface CertificateVerification {
  /** 내려받기 직전에 로그인 비밀번호를 다시 입력(재인증) */
  password: boolean;
  /** 학교 메일로 보낸 6자리 인증번호 */
  emailCode: boolean;
  /** 마이페이지에 등록한 휴대전화번호 뒤 4자리 */
  phoneLast4: boolean;
  /** 관리자가 등록한 생년월일 6자리(YYMMDD) */
  birthDate: boolean;
}

export interface CertificateSettings {
  downloadEnabled: boolean;
  autoIssue: boolean;
  serialPrefix: string;
  verification: CertificateVerification;
  limit: { count: number; period: CertificateLimitPeriod };
}

export const DEFAULT_CERTIFICATE_SETTINGS: CertificateSettings = {
  // 관리자가 본인확인 방법·횟수를 확인하고 직접 켜기 전까지는 학생 내려받기를 막아둔다.
  downloadEnabled: false,
  autoIssue: true,
  serialPrefix: "AIBC",
  verification: { password: true, emailCode: false, phoneLast4: false, birthDate: false },
  limit: { count: 3, period: "day" },
};

const PERIODS: CertificateLimitPeriod[] = ["day", "week", "month", "total", "none"];

/** Firestore에 저장된 설정을 검증해 빈 값은 기본값으로 채운다. 본인확인 방법이 하나도 없으면 비밀번호를 강제한다. */
export function normalizeSettings(raw: unknown): CertificateSettings {
  const d = (raw ?? {}) as Record<string, unknown>;
  const v = (d.verification ?? {}) as Record<string, unknown>;
  const l = (d.limit ?? {}) as Record<string, unknown>;
  const verification: CertificateVerification = {
    password: v.password === undefined ? DEFAULT_CERTIFICATE_SETTINGS.verification.password : v.password === true,
    emailCode: v.emailCode === true,
    phoneLast4: v.phoneLast4 === true,
    birthDate: v.birthDate === true,
  };
  if (!Object.values(verification).some(Boolean)) verification.password = true;
  const period = PERIODS.includes(l.period as CertificateLimitPeriod)
    ? (l.period as CertificateLimitPeriod)
    : DEFAULT_CERTIFICATE_SETTINGS.limit.period;
  const count = Number.isInteger(l.count) && (l.count as number) >= 1 && (l.count as number) <= 100
    ? (l.count as number)
    : DEFAULT_CERTIFICATE_SETTINGS.limit.count;
  const prefix = typeof d.serialPrefix === "string" && /^[A-Z0-9]{1,10}$/.test(d.serialPrefix)
    ? d.serialPrefix
    : DEFAULT_CERTIFICATE_SETTINGS.serialPrefix;
  return {
    downloadEnabled: d.downloadEnabled === true,
    autoIssue: d.autoIssue === undefined ? DEFAULT_CERTIFICATE_SETTINGS.autoIssue : d.autoIssue === true,
    serialPrefix: prefix,
    verification,
    limit: { count, period },
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 횟수 제한을 세기 시작하는 시각. 기간 제한이 없으면 0(전체 기간), 제한 자체가 없으면 null. */
export function limitWindowStart(period: CertificateLimitPeriod, now: number): number | null {
  switch (period) {
    case "day":
      return now - DAY_MS;
    case "week":
      return now - 7 * DAY_MS;
    case "month":
      return now - 30 * DAY_MS;
    case "total":
      return 0;
    case "none":
      return null;
  }
}

/** 남은 내려받기 횟수(제한 없음이면 null)와, 다 썼을 때 다시 받을 수 있는 시각. */
export function remainingDownloads(
  settings: CertificateSettings,
  downloadTimes: number[],
  countResetAt: number,
  now: number
): { remaining: number | null; nextAvailableAt: number | null } {
  const start = limitWindowStart(settings.limit.period, now);
  if (start === null) return { remaining: null, nextAvailableAt: null };
  const from = Math.max(start, countResetAt);
  const used = downloadTimes.filter((t) => t >= from).sort((a, b) => a - b);
  const remaining = Math.max(0, settings.limit.count - used.length);
  if (remaining > 0 || settings.limit.period === "total") return { remaining, nextAvailableAt: null };
  // 기간 안의 가장 오래된 내려받기가 기간 밖으로 밀려나는 시각
  const oldest = used[used.length - settings.limit.count];
  return { remaining, nextAvailableAt: oldest + (now - start) };
}

// ─── 발급 데이터 ──────────────────────────────────────────────────────────────

/** "2026학년도 제1학기" → "2026년 1학기". 형식이 다르면(여름 학기 등) 그대로 쓴다. */
export function completionTermOf(semester: string): string {
  const m = /(\d{4})\s*학년도\s*제?\s*(\d)\s*학기/.exec(semester);
  return m ? `${m[1]}년 ${m[2]}학기` : semester.trim();
}

/** 트랙 이름("피지컬 AI")을 이수증 과정명("피지컬AI")으로. */
export function courseOf(trackLabel: string): string {
  return trackLabel.replace(/\s+/g, "");
}

export interface TrackLike {
  label: string;
  eligibleDepartment?: string;
  subjectsByLevel?: Record<string, string[] | undefined>;
}

/** 신청서에는 트랙이 따로 없어서, 고른 이수 교과목이 들어 있는 트랙을 찾는다 —
 *  src/app/admin/advanced-completers/page.tsx의 inferTrack과 같은 규칙. */
export function inferTrack<T extends TrackLike>(
  app: { level: string; department: string; subjects?: { subjectName?: string }[] },
  tracks: T[]
): T | null {
  const names = (app.subjects ?? []).map((s) => s.subjectName ?? "").filter(Boolean);
  const bySubjects =
    names.length > 0 ? tracks.filter((t) => names.every((n) => t.subjectsByLevel?.[app.level]?.includes(n))) : [];
  if (bySubjects.length === 1) return bySubjects[0];
  const pool = bySubjects.length > 1 ? bySubjects : tracks;
  const byDept = pool.filter((t) => t.eligibleDepartment === app.department);
  return byDept.length === 1 ? byDept[0] : null;
}

/**
 * 번호에 붙는 사업연도. 사업은 3월~이듬해 2월 단위라 1·2월 발급분은 전년도 번호를 이어 쓴다
 * (예: 2027-02-15 발급 → 2026). 발급일 "YYYY-MM-DD" 기준.
 */
export function businessYearOf(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  return month <= 2 ? year - 1 : year;
}

export function formatSerial(year: number, prefix: string, seq: number): string {
  return `${year}-${prefix}-${String(seq).padStart(4, "0")}`;
}

/** 한국 시간 기준 오늘 날짜 "YYYY-MM-DD". */
export function todayKst(now = Date.now()): string {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** "2026-12-02" → "2026년  12월  02일" (원본 이수증과 같은 간격·두 자리 일). */
export function formatIssueDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${y}년  ${m}월  ${d}일`;
}

/** 이름 정렬(가나다) — 같은 날 발급하는 묶음의 번호 순서. */
export function compareKoreanNames(a: { name: string; studentId: string }, b: { name: string; studentId: string }) {
  return a.name.localeCompare(b.name, "ko") || a.studentId.localeCompare(b.studentId);
}

/** 여러 장을 한 파일로 받을 때 이름 — 원본과 같은 "이수증_2026-AIBC-0001~0021_21명.pdf". */
export function bundleFileName(serials: string[]): string {
  const sorted = [...serials].sort();
  if (sorted.length === 1) return `이수증_${sorted[0]}.pdf`;
  const last = sorted[sorted.length - 1];
  const first = sorted[0];
  const samePrefix = first.slice(0, first.lastIndexOf("-")) === last.slice(0, last.lastIndexOf("-"));
  const tail = samePrefix ? last.slice(last.lastIndexOf("-") + 1) : last;
  return `이수증_${first}~${tail}_${sorted.length}명.pdf`;
}

// ─── 본인확인 값 ──────────────────────────────────────────────────────────────

/** 생년월일 입력을 YYMMDD로 맞춘다. 실제 날짜가 아니면 null. (YYMMDD, YYYYMMDD, 구분자 포함 모두 허용) */
export function normalizeBirthDate(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[^0-9]/g, "");
  let yyyy: number, mm: number, dd: number;
  if (digits.length === 8) {
    yyyy = Number(digits.slice(0, 4));
    mm = Number(digits.slice(4, 6));
    dd = Number(digits.slice(6, 8));
  } else if (digits.length === 6) {
    const yy = Number(digits.slice(0, 2));
    yyyy = yy >= 30 ? 1900 + yy : 2000 + yy;
    mm = Number(digits.slice(2, 4));
    dd = Number(digits.slice(4, 6));
  } else return null;
  const d = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (d.getUTCFullYear() !== yyyy || d.getUTCMonth() !== mm - 1 || d.getUTCDate() !== dd) return null;
  return `${String(yyyy).slice(2)}${String(mm).padStart(2, "0")}${String(dd).padStart(2, "0")}`;
}

/** 생년월일은 원문 대신 서버 비밀키로 만든 HMAC만 저장한다 — 6자리라 단순 해시는 대입으로 풀린다. */
export function birthDateHmac(keyB64: string, studentId: string, yymmdd: string): string {
  const key = Buffer.from(crypto.hkdfSync("sha256", Buffer.from(keyB64, "base64"), Buffer.alloc(0), "aura-cert-birth-v1", 32));
  return crypto.createHmac("sha256", key).update(`${studentId}|${yymmdd}`).digest("hex");
}

export function hexEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

export function textEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

// ─── PDF ──────────────────────────────────────────────────────────────────────

export interface CertificatePrintData {
  serial: string;
  name: string;
  department: string;
  studentId: string;
  course: string;
  completionTerm: string;
  level: string;
  issueDate: string;
}

export interface CertificateAssets {
  template: Uint8Array;
  templateType: "jpg" | "png";
  regularFont: Uint8Array;
  boldFont: Uint8Array;
}

// 배경 양식 이미지(1575×2228px)를 A4(595.28×841.89pt)에 꽉 채운다. 좌표는 원본 이수증에서 잰 이미지 픽셀 값이다.
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const PX = PAGE_W / 1575;
const VALUE_X = 491;
const TEXT = rgb(0.07, 0.07, 0.09);
const SERIAL_COLOR = rgb(0.19, 0.2, 0.22);

function drawAt(page: PDFPage, text: string, font: PDFFont, sizePt: number, xPx: number, baselinePx: number, color = TEXT) {
  page.drawText(text, { x: xPx * PX, y: PAGE_H - baselinePx * PX, size: sizePt, font, color });
}

/** 글자 사이를 띄워 쓴다(성명 칸) — pdf-lib drawText에는 자간 옵션이 없어서 한 글자씩 놓는다. */
function drawSpaced(page: PDFPage, text: string, font: PDFFont, sizePt: number, xPx: number, baselinePx: number, spacingPx: number) {
  let x = xPx * PX;
  for (const ch of [...text]) {
    page.drawText(ch, { x, y: PAGE_H - baselinePx * PX, size: sizePt, font, color: TEXT });
    x += font.widthOfTextAtSize(ch, sizePt) + spacingPx * PX;
  }
}

/** 이수증 여러 장을 한 PDF로 만든다(배경 이미지는 한 번만 넣고 모든 쪽이 같이 쓴다). */
export async function renderCertificatesPdf(items: CertificatePrintData[], assets: CertificateAssets): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(items.length === 1 ? `이수증 ${items[0].serial}` : "이수증");
  pdf.setCreator("A.U.R.A 이수증 발급");
  pdf.setProducer("A.U.R.A");
  // pdf-lib 자체 서브셋(subset: true)은 이 글꼴(Noto Sans KR)에서 일부 글자를 빠뜨린다(실제로 "민석"·"20" 등이
  // 비어 보였다). HarfBuzz로 쓰는 글자만 남긴 글꼴을 만들어 통째로 넣는다 — 전체 글꼴(6MB×2)을 넣지 않아도 된다.
  const valueText = items
    .flatMap((c) => [`제 ${c.serial} 호`, c.department, c.studentId, c.course, c.completionTerm, c.level, formatIssueDate(c.issueDate)])
    .join("");
  const nameText = items.map((c) => c.name).join("");
  const [regularSubset, boldSubset] = await Promise.all([
    subsetFont(Buffer.from(assets.regularFont), `${valueText} `, { targetFormat: "truetype" }),
    subsetFont(Buffer.from(assets.boldFont), `${nameText} `, { targetFormat: "truetype" }),
  ]);
  const regular = await pdf.embedFont(regularSubset, { subset: false });
  const bold = await pdf.embedFont(boldSubset, { subset: false });
  const bg: PDFImage = assets.templateType === "png" ? await pdf.embedPng(assets.template) : await pdf.embedJpg(assets.template);

  for (const c of items) {
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    page.drawImage(bg, { x: 0, y: 0, width: PAGE_W, height: PAGE_H });
    drawAt(page, `제 ${c.serial} 호`, regular, 10.5, 150, 227, SERIAL_COLOR);
    drawSpaced(page, c.name, bold, 13.5, VALUE_X, 768, 8);
    drawAt(page, c.department, regular, 12, VALUE_X, 851);
    drawAt(page, c.studentId, regular, 12, VALUE_X, 936);
    drawAt(page, c.course, regular, 12, VALUE_X, 1021);
    drawAt(page, c.completionTerm, regular, 12, VALUE_X, 1105);
    drawAt(page, c.level, regular, 12, VALUE_X, 1191);
    const date = formatIssueDate(c.issueDate);
    const dateWidth = regular.widthOfTextAtSize(date, 13.5);
    page.drawText(date, { x: (PAGE_W - dateWidth) / 2, y: PAGE_H - 1715 * PX, size: 13.5, font: regular, color: TEXT });
  }
  return pdf.save();
}
