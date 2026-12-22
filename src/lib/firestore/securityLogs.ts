import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase/client";

export type SecurityEventType =
  | "rate_limit"
  | "app_check_missing"
  | "recaptcha_failed"
  | "lookup_locked"
  | "cert_verify_locked"
  | "code_exhausted"
  | "admin_denied"
  | "login_locked"
  | "ip_blocked";

export interface AdminSignInLog {
  email: string | null;
  ip: string | null;
  /** 허용 IP 목록 안에서의 로그인인지 (밖이면 알림 메일이 나간다. 차단 모드면 로그인 자체가 막힌다) */
  allowed: boolean;
  userAgent: string | null;
  at: string | null;
}

/** 1시간 단위로 묶인 보안 감지 이벤트 — count는 그 시간 동안 같은 출처에서 발생한 횟수. */
export interface SecurityEvent {
  type: SecurityEventType | string;
  fn: string;
  ipMasked: string | null;
  subject: string | null;
  count: number;
  firstAt: string;
  lastAt: string;
}

export interface DataAccessLog {
  kind: string;
  by: string | null;
  count: number;
  note: string;
  at: string | null;
}

export interface SecurityOverview {
  days: number;
  signIns: AdminSignInLog[];
  events: SecurityEvent[];
  dataAccess: DataAccessLog[];
}

export const SECURITY_EVENT_LABELS: Record<SecurityEventType, { label: string; hint: string; tone: "warn" | "danger" }> = {
  rate_limit: { label: "호출 한도 초과", hint: "같은 IP에서 로그인 없이 쓰는 기능(가입·인증메일·조회)을 짧은 시간에 너무 많이 불렀어요.", tone: "warn" },
  app_check_missing: { label: "봇 의심", hint: "이 사이트의 브라우저 확인 토큰 없이 서버 기능을 불렀어요(스크립트·자동화 도구일 가능성).", tone: "warn" },
  recaptcha_failed: { label: "reCAPTCHA 실패", hint: "자동 입력 방지(reCAPTCHA) 토큰이 없거나 무효이거나 점수가 낮았어요(자동화 도구 가능성). 정상 사용자가 자주 걸리면 상세의 score를 확인하세요.", tone: "warn" },
  lookup_locked: { label: "외부인 조회 잠금", hint: "외부인 신청 조회 비밀번호를 연속으로 틀려 1시간 잠겼어요(대입 시도 가능성).", tone: "danger" },
  cert_verify_locked: { label: "이수증 본인확인 잠금", hint: "이수증 내려받기 본인확인(생년월일·인증번호)을 연속으로 틀려 잠겼어요.", tone: "danger" },
  code_exhausted: { label: "인증번호 시도 초과", hint: "메일 인증번호를 5번 넘게 틀렸어요(대입 시도 가능성).", tone: "danger" },
  login_locked: { label: "로그인 잠금", hint: "학생 계정 비밀번호를 5번 연속 틀려 잠겼어요. 학생이 비밀번호 찾기(학교 메일 인증)로 새 비밀번호를 정하면 풀려요.", tone: "danger" },
  ip_blocked: { label: "차단 IP 접속", hint: "최고 관리자가 차단 목록에 넣은 IP·대역에서 들어온 호출을 막았어요.", tone: "warn" },
  admin_denied: { label: "관리자 기능 무단 호출", hint: "관리자가 아닌 계정이 관리자 전용 서버 기능을 직접 불렀어요. 정상 화면에서는 생기지 않아요.", tone: "danger" },
};

/** 서버 함수 이름 → 화면에 보일 기능 이름 */
export const SECURITY_FN_LABELS: Record<string, string> = {
  registerStudent: "학생 등록",
  requestRegistrationCode: "학생 등록 인증메일",
  requestEmailAccountCode: "메일 가입 인증메일",
  submitEmailAccountRequest: "메일 가입 신청",
  requestPasswordResetCode: "비밀번호 찾기 인증메일",
  passwordResetRequests: "비밀번호 찾기 인증번호",
  passwordResets: "비밀번호 변경 인증번호",
  registrationVerifications: "학생 등록 인증번호",
  emailAccountVerifications: "메일 가입 인증번호",
  checkPrivacyConsent: "개인정보 동의 확인",
  hasPendingStudentRegistration: "가입 신청 확인",
  submitExternalApplication: "외부인 신청",
  lookupExternalApplications: "외부인 신청 조회",
  cancelExternalApplication: "외부인 신청 취소",
  recordView: "방문 집계",
  recordVisit: "방문 집계",
  recordProgramView: "프로그램 조회수",
  recordAnnouncementView: "공지사항 조회수",
  downloadCertificate: "이수증 내려받기",
  certificateEmailCodes: "이수증 메일 인증번호",
  requireAdminAuth: "관리자 기능",
  studentSignIn: "학생 로그인",
};

const overviewFn = httpsCallable<{ days: number }, SecurityOverview>(functions, "getSecurityOverview");

export async function getSecurityOverview(days: number): Promise<SecurityOverview> {
  return (await overviewFn({ days })).data;
}

export interface RateLimitCategory {
  key: string;
  label: string;
  fns: string[];
  defaultLimit: number;
  defaultWindowMinutes: number;
  recommended: string;
  min: number;
  limit: number;
  windowMinutes: number;
  custom: boolean;
}

export interface RateLimitConfig {
  categories: RateLimitCategory[];
  blockedIps: string[];
  myIp: string;
}

const getRateLimitFn = httpsCallable<void, RateLimitConfig>(functions, "getRateLimitConfig");
const setRateLimitFn = httpsCallable<
  { limits: Record<string, { limit: number; windowMinutes: number }>; blockedIps: string[] },
  { ok: true }
>(functions, "setRateLimitConfig");

export async function getRateLimitConfig(): Promise<RateLimitConfig> {
  return (await getRateLimitFn()).data;
}

export async function setRateLimitConfig(limits: Record<string, { limit: number; windowMinutes: number }>, blockedIps: string[]) {
  await setRateLimitFn({ limits, blockedIps });
}
