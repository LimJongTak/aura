import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { withRecaptcha } from "@/lib/firebase/recaptcha";
import { db, functions } from "@/lib/firebase/client";
import type {
  ApplicationStatus,
  EmailAccountRequest,
  StudentRegistrationLog,
  StudentRegistrationRequest,
  StudentRegistrationResult,
} from "@/types/models";

const registrationsRef = () => collection(db, "studentRegistrationRequests");

export interface RegisterStudentInput {
  studentId: string;
  name: string;
  department: string;
  /** 학교 메일로 받은 6자리 인증번호 */
  code: string;
  /** 학생이 정한 비밀번호 — 공용 초기 비밀번호를 거치지 않고 바로 이 비밀번호로 계정을 만든다. */
  newPassword: string;
}

export type RegisterStudentResult = Exclude<StudentRegistrationResult, "failed">;

/** 학생 등록 1단계: 학번의 학교 메일로 인증번호를 보낸다. */
export const requestRegistrationCode = withRecaptcha(httpsCallable<
  { studentId: string },
  { sentTo: string; expiresInMinutes: number; resendCooldownSeconds: number }
>(functions, "requestRegistrationCode"), "requestRegistrationCode");

const registerStudentFn = withRecaptcha(httpsCallable(functions, "registerStudent"), "registerStudent");

/** 학생 등록 2단계 — 메일 인증번호가 맞으면 Cloud Function이 관리자 승인 없이 바로 계정과
 *  students 문서를 만든다. 이미 쓰던 학번이면 아무것도 바꾸지 않는다. */
export async function registerStudent(input: RegisterStudentInput): Promise<RegisterStudentResult> {
  const res = await registerStudentFn({
    studentId: input.studentId.trim(),
    name: input.name.trim(),
    department: input.department.trim(),
    code: input.code,
    newPassword: input.newPassword,
  });
  return (res.data as { status: RegisterStudentResult }).status;
}

function toMillis(v: unknown): number {
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v === "number") return v;
  return 0;
}

const LOG_LIMIT = 500;

/** 관리자 화면용 등록 시도 기록(최신순). 기록 기능이 생기기 전 잠깐 동안 자동 등록된 건은
 *  studentRegistrationRequests에 autoApproved로만 남아 있어 "신규 등록"으로 합쳐 보여준다. */
export async function listStudentRegistrationLogs(): Promise<StudentRegistrationLog[]> {
  const [logSnap, legacySnap] = await Promise.all([
    getDocs(query(collection(db, "studentRegistrationLogs"), orderBy("createdAt", "desc"), limit(LOG_LIMIT))),
    getDocs(query(registrationsRef(), where("autoApproved", "==", true))),
  ]);
  const logs = logSnap.docs.map((d) => {
    const data = d.data();
    return { id: d.id, ...data, createdAt: toMillis(data.createdAt) } as StudentRegistrationLog;
  });
  const legacy = legacySnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      studentId: data.studentId,
      name: data.name,
      department: data.department,
      isParticipating: data.isParticipating,
      result: "created",
      createdAt: toMillis(data.requestedAt),
    } as StudentRegistrationLog;
  });
  return [...logs, ...legacy].sort((a, b) => b.createdAt - a.createdAt);
}

export async function listPendingStudentRegistrations(): Promise<StudentRegistrationRequest[]> {
  const q = query(registrationsRef(), where("status", "==", "검토중"), orderBy("requestedAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return { id: d.id, ...data, requestedAt: toMillis(data.requestedAt) } as StudentRegistrationRequest;
  });
}

const approveStudentRegistrationFn = httpsCallable(functions, "approveStudentRegistration");

/** 승인: Cloud Function이 학번@s.scnu.ac.kr 계정(초기 비밀번호 00000000)과 students 문서를
 * 함께 만들고, 신청 상태를 승인으로 바꾼다. */
export async function approveStudentRegistration(request: StudentRegistrationRequest): Promise<void> {
  await approveStudentRegistrationFn({ requestId: request.id });
}

// ─── 학번 메일을 쓰지 않는 학생의 가입 신청 (학교 메일 인증 → 관리자 승인) ───────────────

/** 메일 가입 신청 1단계: 입력한 학교 메일(@s.scnu.ac.kr)로 인증번호를 보낸다. */
export const requestEmailAccountCode = withRecaptcha(httpsCallable<
  { email: string },
  { sentTo: string; expiresInMinutes: number; resendCooldownSeconds: number }
>(functions, "requestEmailAccountCode"), "requestEmailAccountCode");

/** 메일 가입 신청 2단계: 인증번호가 맞으면 승인 대기(로그인 불가) 계정과 신청 문서를 만든다. */
export const submitEmailAccountRequest = withRecaptcha(httpsCallable<
  { email: string; studentId: string; name: string; department: string; code: string; newPassword: string },
  { status: "pending" }
>(functions, "submitEmailAccountRequest"), "submitEmailAccountRequest");

const approveEmailAccountRequestFn = httpsCallable<{ requestId: string }, { success: boolean }>(
  functions,
  "approveEmailAccountRequest"
);
const rejectEmailAccountRequestFn = httpsCallable<{ requestId: string; note?: string }, { success: boolean }>(
  functions,
  "rejectEmailAccountRequest"
);

/** 관리자 화면용 승인 대기 중인 메일 가입 신청(최신순). */
export async function listPendingEmailAccountRequests(): Promise<EmailAccountRequest[]> {
  const snap = await getDocs(query(collection(db, "emailAccountRequests"), where("status", "==", "검토중")));
  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        requestedAt: toMillis(data.requestedAt),
        processedAt: toMillis(data.processedAt),
      } as EmailAccountRequest;
    })
    .sort((a, b) => b.requestedAt - a.requestedAt);
}

/** 승인: 계정을 활성화하고 학생명단의 학번에 이 메일 계정을 본인으로 묶는다(Cloud Function). */
export async function approveEmailAccountRequest(id: string): Promise<void> {
  await approveEmailAccountRequestFn({ requestId: id });
}

/** 반려: 승인 대기 계정을 지우고 신청을 반려로 표시한다(Cloud Function). */
export async function rejectEmailAccountRequest(id: string, note?: string): Promise<void> {
  await rejectEmailAccountRequestFn({ requestId: id, note });
}

export async function rejectStudentRegistration(id: string, note?: string): Promise<void> {
  await updateDoc(doc(db, "studentRegistrationRequests", id), {
    status: "반려" satisfies ApplicationStatus,
    note: note ?? "",
    processedAt: serverTimestamp(),
  });
}
