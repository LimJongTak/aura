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

export async function downloadCertificatesAsAdmin(serials: string[]): Promise<{ skipped: number }> {
  const { data } = await renderAdminFn({ serials });
  savePdf(data.pdfBase64, data.fileName);
  return { skipped: data.skipped };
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

function savePdf(base64: string, fileName: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
