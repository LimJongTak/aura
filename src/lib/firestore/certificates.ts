import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions } from "@/lib/firebase/client";
import type {
  Certificate,
  CertificateDownloadLog,
  CertificateLimitPeriod,
  CertificateSettings,
  CertificateVerification,
} from "@/types/models";

export const VERIFICATION_LABELS: Record<keyof CertificateVerification, { label: string; hint: string }> = {
  password: { label: "로그인 비밀번호 재입력", hint: "내려받기 직전에 비밀번호를 다시 입력" },
  emailCode: { label: "학교 메일 인증번호", hint: "로그인 메일로 6자리 인증번호 발송" },
  phoneLast4: { label: "휴대전화번호 뒤 4자리", hint: "마이페이지에 등록한 번호 기준 (미등록 학생은 받을 수 없음)" },
  birthDate: { label: "생년월일 6자리", hint: "관리자가 등록한 생년월일 기준 (미등록 학생은 받을 수 없음)" },
};

export const LIMIT_PERIOD_LABELS: Record<CertificateLimitPeriod, string> = {
  day: "하루(24시간)",
  week: "7일",
  month: "30일",
  total: "전체 기간",
  none: "제한 없음",
};

/** 서버(functions/src/certificateCore.ts)의 DEFAULT_CERTIFICATE_SETTINGS와 같은 값. */
export const DEFAULT_CERTIFICATE_SETTINGS: CertificateSettings = {
  downloadEnabled: false,
  autoIssue: true,
  serialPrefix: "AIBC",
  verification: { password: true, emailCode: false, phoneLast4: false, birthDate: false },
  limit: { count: 3, period: "day" },
};

// ─── 관리자 ──────────────────────────────────────────────────────────────────

export function subscribeCertificates(cb: (items: Certificate[]) => void, onError?: () => void) {
  return onSnapshot(
    collection(db, "certificates"),
    (snap) => cb(snap.docs.map((d) => d.data() as Certificate).sort((a, b) => a.serial.localeCompare(b.serial))),
    () => onError?.()
  );
}

export function subscribeCertificateSettings(cb: (s: CertificateSettings) => void) {
  return onSnapshot(doc(db, "certificateSettings", "config"), (snap) => {
    const d = snap.data() as Partial<CertificateSettings> | undefined;
    cb({
      ...DEFAULT_CERTIFICATE_SETTINGS,
      ...d,
      verification: { ...DEFAULT_CERTIFICATE_SETTINGS.verification, ...d?.verification },
      limit: { ...DEFAULT_CERTIFICATE_SETTINGS.limit, ...d?.limit },
    });
  });
}

export async function saveCertificateSettings(s: CertificateSettings): Promise<void> {
  await setDoc(
    doc(db, "certificateSettings", "config"),
    {
      downloadEnabled: s.downloadEnabled,
      autoIssue: s.autoIssue,
      serialPrefix: s.serialPrefix,
      verification: s.verification,
      limit: s.limit,
    },
    { merge: true }
  );
}

/**
 * 번호에 붙는 사업연도. 사업은 3월~이듬해 2월 단위라 1·2월 발급분은 전년도 번호를 이어 쓴다
 * (예: 2027-02-15 → 2026). 서버(functions/src/certificateCore.ts)와 같은 규칙.
 */
export function businessYearOf(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  return month <= 2 ? year - 1 : year;
}

/** 다음에 붙을 일련번호(없으면 1). */
export async function getNextCertificateSeq(year: number, prefix: string): Promise<number> {
  const snap = await getDoc(doc(db, "certificateCounters", `${year}-${prefix}`));
  return Number(snap.data()?.next ?? 1);
}

export function subscribeCertificateDownloads(cb: (items: CertificateDownloadLog[]) => void) {
  return onSnapshot(query(collection(db, "certificateDownloads"), orderBy("at", "desc"), limit(200)), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CertificateDownloadLog))
  );
}

export type CertificateEditableFields = Pick<
  Certificate,
  "name" | "department" | "course" | "completionTerm" | "level" | "issueDate"
>;

export async function updateCertificate(
  serial: string,
  patch: Partial<CertificateEditableFields & Pick<Certificate, "status" | "revokedReason" | "downloadBlocked" | "countResetAt">>
): Promise<void> {
  await updateDoc(doc(db, "certificates", serial), { ...patch, updatedAt: Date.now(), updatedBy: auth.currentUser?.uid ?? "" });
}

export interface IssueCertificatesResult {
  issued: { serial: string; name: string; studentId: string }[];
  skipped: { key: string; studentId: string; name: string; reason: string }[];
  remaining: number;
  autoDisabled?: boolean;
}

const issueCertificatesFn = httpsCallable<
  { keys?: string[]; issueDate?: string; auto?: boolean },
  IssueCertificatesResult
>(functions, "issueCertificates");

/** 지급완료됐지만 이수증이 없는 건을 발급한다. keys(“학기|학번”)를 주면 그 건만. 200명 넘게 남으면 이어서 부른다. */
export async function issueCertificates(opts: { keys?: string[]; issueDate?: string; auto?: boolean } = {}) {
  const all: IssueCertificatesResult = { issued: [], skipped: [], remaining: 0 };
  for (let round = 0; round < 20; round++) {
    const { data } = await issueCertificatesFn(opts);
    all.issued.push(...data.issued);
    all.skipped = data.skipped;
    all.autoDisabled = data.autoDisabled;
    if (!data.remaining || data.issued.length === 0) break;
  }
  return all;
}

const renderAdminFn = httpsCallable<{ serials: string[] }, { fileName: string; pdfBase64: string; skipped: number }>(
  functions,
  "renderCertificatesAdmin",
  { timeout: 130_000 }
);

/**
 * 관리자 일괄 내려받기.
 * - "merged": 서버가 만든 한 PDF 그대로(원본처럼 "이수증_…~0021_21명.pdf").
 * - "split": 같은 PDF를 브라우저에서 한 장씩 나눠 "이수증_번호_이름.pdf" 파일들을 ZIP 하나로 묶는다.
 *   서버는 발급 상태인 건만 번호순으로 한 장씩 그리므로, 같은 규칙으로 고른 목록과 쪽 수가 맞는지 확인한다.
 */
export async function downloadCertificatesAsAdmin(
  certs: Pick<Certificate, "serial" | "name" | "status">[],
  mode: "merged" | "split" = "merged"
): Promise<{ skipped: number }> {
  const { data } = await renderAdminFn({ serials: certs.map((c) => c.serial) });
  if (mode === "merged") {
    savePdf(data.pdfBase64, data.fileName);
    return { skipped: data.skipped };
  }
  const issued = [...new Map(certs.filter((c) => c.status === "발급").map((c) => [c.serial, c])).values()].sort((a, b) =>
    a.serial.localeCompare(b.serial)
  );
  const [{ PDFDocument }, { zipSync }] = await Promise.all([import("pdf-lib"), import("fflate")]);
  const merged = await PDFDocument.load(base64ToBytes(data.pdfBase64));
  if (merged.getPageCount() !== issued.length) {
    throw new Error(`쪽 수(${merged.getPageCount()})와 이수증 수(${issued.length})가 맞지 않아요.`);
  }
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < issued.length; i++) {
    const single = await PDFDocument.create();
    const [page] = await single.copyPages(merged, [i]);
    single.addPage(page);
    files[safeFileName(`이수증_${issued[i].serial}_${issued[i].name}.pdf`)] = await single.save();
  }
  // PDF는 이미 압축돼 있어 다시 압축해도 거의 줄지 않는다 — 그대로 담아 빠르게 묶는다.
  const zip = zipSync(files, { level: 0 });
  saveBlob(new Blob([zip as BlobPart], { type: "application/zip" }), data.fileName.replace(/\.pdf$/i, ".zip"));
  return { skipped: data.skipped };
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "_");
}

const setBirthDatesFn = httpsCallable<
  { entries?: { studentId: string; birthDate: string }[]; remove?: string[] },
  { saved: number; removed: number; invalid: { studentId: string; birthDate: string }[] }
>(functions, "setCertificateBirthDates");

export async function setCertificateBirthDates(entries: { studentId: string; birthDate: string }[], remove: string[] = []) {
  return (await setBirthDatesFn({ entries, remove })).data;
}

const identityStatusFn = httpsCallable<void, { phoneStudentIds: string[]; birthStudentIds: string[] }>(
  functions,
  "listCertificateIdentityStatus"
);

export async function listCertificateIdentityStatus() {
  const { data } = await identityStatusFn();
  return { phone: new Set(data.phoneStudentIds), birth: new Set(data.birthStudentIds) };
}

const uploadTemplateFn = httpsCallable<{ imageBase64: string }, { templateUpdatedAt: number }>(
  functions,
  "uploadCertificateTemplate"
);

export async function uploadCertificateTemplate(file: File): Promise<void> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  await uploadTemplateFn({ imageBase64: btoa(bin) });
}

// ─── 학생 ─────────────────────────────────────────────────────────────────────

export interface MyCertificate {
  serial: string;
  course: string;
  completionTerm: string;
  level: string;
  issueDate: string;
  downloadBlocked: boolean;
  /** 남은 내려받기 횟수 — 제한이 없으면 null */
  remaining: number | null;
  nextAvailableAt: number | null;
}

export interface MyCertificatesInfo {
  downloadEnabled: boolean;
  verification: CertificateVerification;
  limit: { count: number; period: CertificateLimitPeriod };
  hasPhone: boolean;
  hasBirthDate: boolean;
  emailMasked: string;
  certificates: MyCertificate[];
}

const listMyFn = httpsCallable<void, MyCertificatesInfo>(functions, "listMyCertificates");

export async function listMyCertificates(): Promise<MyCertificatesInfo> {
  return (await listMyFn()).data;
}

const requestCodeFn = httpsCallable<void, { sentTo: string }>(functions, "requestCertificateEmailCode");

export async function requestCertificateEmailCode(): Promise<string> {
  return (await requestCodeFn()).data.sentTo;
}

const downloadFn = httpsCallable<
  { serial: string; emailCode?: string; phoneLast4?: string; birthDate?: string },
  { fileName: string; pdfBase64: string }
>(functions, "downloadCertificate", { timeout: 70_000 });

export async function downloadMyCertificate(input: {
  serial: string;
  emailCode?: string;
  phoneLast4?: string;
  birthDate?: string;
}): Promise<void> {
  const { data } = await downloadFn(input);
  savePdf(data.pdfBase64, data.fileName);
}

function base64ToBytes(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function savePdf(base64: string, fileName: string) {
  saveBlob(new Blob([base64ToBytes(base64) as BlobPart], { type: "application/pdf" }), fileName);
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
