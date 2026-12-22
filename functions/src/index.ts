import { setGlobalOptions } from "firebase-functions/v2";
import { onCall, HttpsError, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  burnPinCheck,
  decryptPrivate,
  encryptPrivate,
  hashPin,
  lookupKeyOf,
  maskEmail,
  maskPhone as maskExternalPhone,
  pinMatches,
} from "./externalPii";
import {
  cleanText,
  isOwnApplicationFileUrl,
  parseAdminEditedAnswers,
  parseExternalAnswers,
  parseExternalEmail,
  parseExternalName,
  parseExternalPhone,
  parseExternalPin,
  parseExternalRoute,
  parseExternalFile,
  type ExternalQuestion,
} from "./externalValidation";
import { clientIp, type RawRequestLike } from "./requestIp";
import {
  adminTokenProblem,
  isIpAllowed,
  isValidIpEntry,
  looksLikeAdminAccount,
  parseAdminEmail,
  parseAdminName,
} from "./adminAccess";
import { beforeUserSignedIn } from "firebase-functions/v2/identity";
import { defineSecret, defineString } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import { Resend } from "resend";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  birthDateHmac,
  bundleFileName,
  compareKoreanNames,
  completionTermOf,
  courseOf,
  businessYearOf,
  formatSerial,
  hexEqual,
  inferTrack,
  isIsoDate,
  normalizeBirthDate,
  normalizeSettings,
  remainingDownloads,
  renderCertificatesPdf,
  textEqual,
  todayKst,
  type CertificateAssets,
  type CertificatePrintData,
  type CertificateSettings,
  type TrackLike,
} from "./certificateCore";

admin.initializeApp();
setGlobalOptions({ region: "asia-northeast3" });

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
// 학생 계좌번호를 암호화하는 대칭키(base64, 32바이트). 클라이언트에는 절대 전달되지
// 않고 Cloud Functions 런타임에만 주입된다 — 생성/등록 방법은 README 참고.
const BANK_ACCOUNT_ENC_KEY = defineSecret("BANK_ACCOUNT_ENC_KEY");
// 학생 휴대전화번호 전용 대칭키(base64, 32바이트). 예전에는 계좌번호 키를 함께 써서 한 키가
// 새면 두 정보가 함께 풀렸다 — 키를 분리해 피해 범위를 나눈다.
const PHONE_ENC_KEY = defineSecret("PHONE_ENC_KEY");
const STUDENT_EMAIL_DOMAIN = "s.scnu.ac.kr";
// 새 학생 계정의 초기 비밀번호 — src/components/auth/PasswordUi.tsx의 INITIAL_PASSWORD와 같게 유지한다.
// Firebase Auth 비밀번호 정책(8자 이상)이 관리자 SDK 계정 생성에도 적용되므로 8자리여야 한다.
const INITIAL_PASSWORD = "00000000";
const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_EXPORT_BATCH = 1000;

/** AES-256-GCM으로 평문을 암호화해 "iv.authTag.ciphertext"(각 base64) 형태로 합친다. */
function encryptSecret(plaintext: string, keyB64: string): string {
  const key = Buffer.from(keyB64, "base64");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv, authTag, ciphertext].map((b) => b.toString("base64")).join(".");
}

/** encryptSecret로 만든 값을 원래 평문으로 복호화한다. */
function decryptSecret(payload: string, keyB64: string): string {
  const [ivB64, authTagB64, ciphertextB64] = payload.split(".");
  const key = Buffer.from(keyB64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(authTagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextB64, "base64")), decipher.final()]).toString("utf8");
}

function studentIdFromEmail(email: string): string {
  return email.split("@")[0];
}

function toStudentEmail(studentId: string): string {
  return `${studentId}@${STUDENT_EMAIL_DOMAIN}`;
}

type StudentAuth = CallableRequest["auth"];

/** 로그인한 학생의 학번. 학번 메일을 쓰지 않는 학생(로그인 아이디가 tetelong@s.scnu.ac.kr 같은
 *  계정)은 관리자 승인·전환 스크립트가 Auth 커스텀 클레임 studentId를 심어두므로 그 값을 쓰고,
 *  나머지는 {학번}@s.scnu.ac.kr 이메일에서 꺼낸다. 커스텀 클레임은 Admin SDK로만 쓸 수 있다. */
function requireStudentAuth(auth: StudentAuth): string {
  const claim = auth?.token.studentId;
  if (typeof claim === "string" && claim) return claim;
  const authEmail = auth?.token.email as string | undefined;
  if (!authEmail || !authEmail.endsWith(`@${STUDENT_EMAIL_DOMAIN}`)) {
    throw new HttpsError("permission-denied", "학생 계정으로 로그인해주세요.");
  }
  return studentIdFromEmail(authEmail);
}

/** 현재 시각(초) — ID 토큰의 auth_time과 같은 단위. students.passwordChangedAt에 저장해,
 *  firestore.rules·storage.rules·requireActiveStudent가 이 시각 이전에 로그인한 세션을 거부하는 기준으로 쓴다. */
function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** 학생 본인이면서 초기 비밀번호를 이미 바꾼 계정인지 확인한다. 초기 비밀번호는
 *  모두가 아는 값이라, 바꾸기 전 계정으로는 계좌·전화번호 같은 개인정보를 다루지 못하게 한다.
 *  같은 이메일로 따로 만들어진 Auth 계정(authUid 불일치)과, 비밀번호를 바꾸기 전에 로그인해 둔
 *  세션(auth_time < passwordChangedAt — 초기 비밀번호로 미리 로그인해 둔 제3자 등)도 거부한다. */
async function requireActiveStudent(auth: StudentAuth): Promise<string> {
  const studentId = requireStudentAuth(auth);
  const snap = await admin.firestore().collection("students").doc(studentId).get();
  const data = snap.data();
  if (!snap.exists || data?.mustChangePassword === true) {
    throw new HttpsError("failed-precondition", "초기 비밀번호를 먼저 변경해주세요.");
  }
  if (data?.authUid && data.authUid !== auth!.uid) {
    throw new HttpsError("permission-denied", "학생 계정으로 로그인해주세요.");
  }
  if (auth!.token.auth_time < ((data?.passwordChangedAt as number | undefined) ?? 0)) {
    throw new HttpsError("unauthenticated", "비밀번호가 변경되었습니다. 다시 로그인해주세요.");
  }
  return studentId;
}

/** 학생 비밀번호를 바꾸고, 그 전에 로그인해 둔 모든 세션을 끊는다 — refresh token은 폐기하고,
 *  아직 남아 있는 ID 토큰(최대 1시간)은 passwordChangedAt 이전 auth_time이라 규칙·함수에서 거부된다.
 *  authUid도 함께 기록해 이 Auth 계정만 학생 본인으로 인정되게 한다. */
async function setStudentPassword(uid: string, studentId: string, newPassword: string): Promise<void> {
  await admin.auth().updateUser(uid, { password: newPassword });
  await admin.auth().revokeRefreshTokens(uid);
  await admin
    .firestore()
    .collection("students")
    .doc(studentId)
    .set({ mustChangePassword: false, authUid: uid, passwordChangedAt: nowSeconds() }, { merge: true });
  // 비밀번호를 새로 정했으면 로그인 실패 잠금을 푼다 — 잠긴 학생은 "비밀번호 찾기"(학교 메일 인증) 후 다시 쓸 수 있다.
  await loginGuardRef(uid).delete();
}

function clientIpHash(request: RawRequestLike): string {
  return crypto.createHash("sha256").update(clientIp(request)).digest("hex").slice(0, 32);
}

/** Firestore 문서 ID로 쓸 값인지 — "/"가 들어가면 다른 경로(하위 컬렉션)를 가리키게 된다. */
function isDocId(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 128 && !v.includes("/") && v !== "." && v !== "..";
}

/**
 * App Check(reCAPTCHA Enterprise) — 로그인 없이 부르는 함수를 이 사이트의 실제 브라우저에서만 부를 수 있게 한다.
 * IP를 바꿔 가며 인증 메일을 대량 발송하게 하는 봇은 IP별 제한만으로는 막지 못한다.
 * APP_CHECK_MODE(functions/.env): "off" | "monitor"(토큰 없는 호출을 기록만) | "enforce"(거부).
 * 사이트에 reCAPTCHA 키를 넣어 배포하고 monitor로 정상 호출에 토큰이 붙는 걸 확인한 뒤 enforce로 바꾼다.
 */
const APP_CHECK_MODE = defineString("APP_CHECK_MODE", { default: "off" });

type AppCheckedRequest = RawRequestLike & { app?: { appId: string } };

async function appCheckPassed(request: AppCheckedRequest, name: string): Promise<boolean> {
  // onCall은 토큰이 붙어 있으면 검증한 뒤에만 request.app을 채운다(위조·만료 토큰은 함수 진입 전에 거부).
  if (request.app) return true;
  const mode = APP_CHECK_MODE.value();
  if (mode === "off") return true;
  logger.warn("App Check 토큰 없는 호출", { fn: name, mode });
  await recordSecurityEvent("app_check_missing", name, { request, detail: { mode } });
  return mode !== "enforce";
}

/**
 * reCAPTCHA v3(점수 방식, 화면에 체크박스 없음) — 로그인 없이 부르는 함수마다 화면이 그 함수 이름을 action으로 토큰을 받아
 * 호출 데이터의 recaptchaToken에 실어 보낸다(src/lib/firebase/recaptcha.ts). 서버가 구글 siteverify로 토큰·action·점수를 확인한다.
 * App Check와 별개의 2차 확인이다: App Check는 "이 사이트에서 온 호출인가", 이 검사는 호출 하나하나가 "사람의 동작인가"를 본다.
 * RECAPTCHA_MODE(functions/.env): "off" | "monitor"(실패를 기록만) | "enforce"(거부). 비밀 키는 RECAPTCHA_SECRET_KEY 시크릿.
 * 이 검사를 거치는 함수(enforceRateLimit를 부르는 함수)는 옵션의 secrets에 RECAPTCHA_SECRET_KEY를 넣어야 한다.
 */
const RECAPTCHA_SECRET_KEY = defineSecret("RECAPTCHA_SECRET_KEY");
const RECAPTCHA_MODE = defineString("RECAPTCHA_MODE", { default: "off" });
/** 구글 권장 기본값. 0.0(봇)~1.0(사람). 학교 공용 PC·VPN에서 정상 사용자가 낮게 나오면 로그(detail.score)를 보고 내린다. */
const RECAPTCHA_MIN_SCORE = 0.5;

type RecaptchaRequest = AppCheckedRequest & { data?: unknown };

async function recaptchaPassed(request: RecaptchaRequest, name: string): Promise<boolean> {
  const mode = RECAPTCHA_MODE.value();
  if (mode === "off") return true;
  const token = (request.data as { recaptchaToken?: unknown } | null | undefined)?.recaptchaToken;
  let reason: string;
  let score: number | null = null;
  if (typeof token !== "string" || token.length === 0 || token.length > 4096) {
    reason = "missing";
  } else {
    try {
      const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret: RECAPTCHA_SECRET_KEY.value(), response: token, remoteip: clientIp(request) }),
        signal: AbortSignal.timeout(5000),
      });
      const v = (await res.json()) as { success?: boolean; score?: number; action?: string; "error-codes"?: string[] };
      score = typeof v.score === "number" ? v.score : null;
      if (!v.success) reason = `invalid:${(v["error-codes"] ?? []).join(",") || "unknown"}`;
      else if (v.action !== name) reason = `action:${String(v.action).slice(0, 40)}`;
      else if (score === null || score < RECAPTCHA_MIN_SCORE) reason = "low_score";
      else return true;
    } catch (e) {
      // 구글 쪽 장애로 확인 자체를 못 하면 정상 사용자를 막지 않는다(IP 제한·App Check가 남아 있다).
      logger.error("reCAPTCHA siteverify 호출 실패", { fn: name, error: String(e) });
      return true;
    }
  }
  logger.warn("reCAPTCHA 확인 실패", { fn: name, mode, reason, score });
  await recordSecurityEvent("recaptcha_failed", name, { request, detail: { mode, reason, score } });
  return mode !== "enforce";
}

/** 로그인 없이 부르는 함수의 남용(대량 등록·이름 대조 등)을 막기 위한 IP별 호출 횟수 제한.
 *  IP는 해시로만 저장한다. 학교 와이파이처럼 여러 학생이 한 IP를 쓰는 경우를 고려해 넉넉히 잡는다. */
async function enforceRateLimit(
  request: RecaptchaRequest,
  name: string,
  limit: number,
  windowSeconds: number
): Promise<void> {
  if (await isBlockedIp(request, name)) {
    throw new HttpsError("permission-denied", "보안상의 이유로 지금 접속한 네트워크에서는 이용할 수 없습니다. 사업단에 문의해주세요.");
  }
  if (!(await appCheckPassed(request, name))) {
    throw new HttpsError("failed-precondition", "브라우저 확인에 실패했습니다. 페이지를 새로고침한 뒤 다시 시도해주세요.");
  }
  if (!(await recaptchaPassed(request, name))) {
    throw new HttpsError("failed-precondition", "자동 입력 방지 확인에 실패했습니다. 페이지를 새로고침한 뒤 다시 시도해주세요.");
  }
  if (!(await consumeRateLimit(request, name, limit, windowSeconds))) {
    throw new HttpsError("resource-exhausted", "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.");
  }
}

/** enforceRateLimit와 같지만 한도를 넘으면 오류 대신 false를 돌려준다 (조회수처럼 조용히 무시할 호출용). */
async function consumeRateLimit(
  request: RawRequestLike,
  name: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  // 최고 관리자가 보안 로그 화면에서 정한 값이 있으면 그 값을 쓴다(없으면 호출한 곳의 기본값).
  const override = await rateLimitOverride(name);
  if (override) {
    limit = override.limit;
    windowSeconds = override.windowMinutes * 60;
  }
  if (await isBlockedIp(request, name)) return false;
  const ref = admin.firestore().collection("rateLimits").doc(`${name}_${clientIpHash(request)}`);
  const now = Date.now();
  return admin.firestore().runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    const windowStart = (data?.windowStart as number | undefined) ?? 0;
    const inWindow = now - windowStart < windowSeconds * 1000;
    const count = inWindow ? ((data?.count as number | undefined) ?? 0) : 0;
    if (count >= limit) return false;
    tx.set(ref, {
      windowStart: inWindow ? windowStart : now,
      count: count + 1,
      expiresAt: admin.firestore.Timestamp.fromMillis(now + windowSeconds * 1000),
    });
    return true;
  }).then(async (ok) => {
    if (!ok) await recordSecurityEvent("rate_limit", name, { request, detail: { limit, windowSeconds } });
    return ok;
  });
}

// ─── 보안 감지 기록 (최고 관리자 "보안 로그" 화면) ───────────────────────────────

type SecurityEventType =
  | "rate_limit" // IP별 호출 한도 초과
  | "app_check_missing" // 이 사이트 브라우저가 아닌 곳(봇·스크립트)에서의 호출 의심
  | "recaptcha_failed" // reCAPTCHA v3 토큰 없음·무효·낮은 점수(자동화 의심)
  | "lookup_locked" // 외부인 조회 비밀번호 연속 실패로 잠금
  | "cert_verify_locked" // 이수증 본인확인 연속 실패로 잠금
  | "code_exhausted" // 메일 인증번호 시도 횟수 초과
  | "admin_denied" // 관리자가 아닌 계정이 관리자 기능을 호출
  | "login_locked" // 학생 로그인 비밀번호 5회 실패로 계정 잠금
  | "ip_blocked"; // 최고 관리자가 차단한 IP에서의 호출

const SECURITY_EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** IP를 화면에 보여줄 만큼만 남긴다(IPv4는 마지막 자리, IPv6는 앞 3마디 뒤를 가린다). 원문은 저장하지 않는다. */
function maskIp(ip: string): string {
  if (!ip || ip === "unknown") return "알 수 없음";
  if (ip.includes(":")) return ip.split(":").slice(0, 3).join(":") + ":*";
  const p = ip.split(".");
  return p.length === 4 ? `${p[0]}.${p[1]}.${p[2]}.*` : "알 수 없음";
}

/**
 * 보안 감지 이벤트를 남긴다. 같은 종류·함수·IP(또는 대상)는 1시간 단위 문서 하나에 횟수만 올려, 공격이 몰려도 문서가
 * 폭증하지 않는다. 90일 뒤 지운다(expiresAt TTL). 기록 실패가 본래 기능을 막으면 안 되므로 오류는 삼킨다.
 */
async function recordSecurityEvent(
  type: SecurityEventType,
  fn: string,
  opts: { request?: RawRequestLike; subject?: string; detail?: Record<string, unknown> } = {}
): Promise<void> {
  try {
    const now = Date.now();
    const ip = opts.request ? clientIp(opts.request) : "";
    const who = opts.request ? clientIpHash(opts.request) : crypto.createHash("sha256").update(opts.subject ?? "-").digest("hex").slice(0, 16);
    const hour = Math.floor(now / 3_600_000);
    const ref = admin.firestore().collection("securityEvents").doc(`${type}_${fn}_${who}_${hour}`.slice(0, 1400));
    await ref.set(
      {
        type,
        fn,
        ipMasked: ip ? maskIp(ip) : null,
        subject: opts.subject ? opts.subject.slice(0, 80) : null,
        detail: opts.detail ?? null,
        count: admin.firestore.FieldValue.increment(1),
        firstAt: hour * 3_600_000,
        lastAt: now,
        expiresAt: admin.firestore.Timestamp.fromMillis(now + SECURITY_EVENT_RETENTION_MS),
      },
      { merge: true }
    );
  } catch (e) {
    logger.error("보안 이벤트 기록 실패", e);
  }
}

/** 관리자 함수 공통 확인. firestore.rules의 isAdmin()과 같은 조건이다: admin 클레임(Admin SDK만 심을 수 있음) +
 *  TOTP 2단계 인증으로 로그인한 세션 + 로그인 후 12시간 이내 + admins/{uid} 문서 존재. 허용 IP 확인은
 *  로그인 시점에 beforeAdminSignIn이 한다. 정지된(disabled) 관리자 문서는 권한이 없다. */
async function requireAdminAuth(auth: CallableRequest["auth"]): Promise<FirebaseFirestore.DocumentData> {
  if (!auth?.uid) throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
  if (auth.token.admin !== true) {
    // 관리자 클레임조차 없는 계정(학생 등)이 관리자 함수를 직접 부른 경우 — 정상 화면에서는 일어나지 않는다.
    await recordSecurityEvent("admin_denied", "requireAdminAuth", { subject: String(auth.token.email ?? auth.uid) });
  }
  const problem = adminTokenProblem(auth.token as unknown as Record<string, unknown>, Math.floor(Date.now() / 1000));
  if (problem) throw new HttpsError("permission-denied", problem);
  const doc = await admin.firestore().collection("admins").doc(auth.uid).get();
  if (!doc.exists || doc.data()?.disabled === true) throw new HttpsError("permission-denied", "관리자 권한이 없습니다.");
  return doc.data() ?? {};
}

/** 최고 관리자(관리자 계정·허용 IP 관리 권한)만. superAdmin 클레임 + admins 문서 role "super"를 모두 본다. */
async function requireSuperAdmin(auth: CallableRequest["auth"]): Promise<string> {
  const data = await requireAdminAuth(auth);
  if (auth?.token.superAdmin !== true || data.role !== "super") {
    throw new HttpsError("permission-denied", "최고 관리자만 할 수 있습니다.");
  }
  return auth.uid;
}

/** 6자리 인증번호를 생성해 Firestore에 저장하고 학생의 학교 이메일로 발송한다. */
export const requestPasswordChangeCode = onCall({ secrets: [RESEND_API_KEY] }, async (request) => {
  const studentId = requireStudentAuth(request.auth);

  // 비밀번호 찾기와 같은 방식: 안전한 난수로 만들고 해시로만 저장하며, 재발송 간격·시간당 횟수를 제한한다.
  const code = await issueEmailCode(admin.firestore().collection("passwordResets").doc(studentId), {
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  // 로그인한 계정의 이메일로 보낸다 — 학번 메일을 쓰지 않는 학생은 그 학생의 로그인 메일이다.
  const to = request.auth!.token.email as string;
  await sendCodeEmail(to, code, { title: "비밀번호 변경", note: "본인이 요청하지 않았다면 이 메일을 무시해주세요." });

  return { sentTo: to };
});

/** 인증번호를 검증하고 통과하면 새 비밀번호로 변경한다. */
export const verifyCodeAndChangePassword = onCall(async (request) => {
  const studentId = requireStudentAuth(request.auth);
  const { code, newPassword } = request.data as { code?: string; newPassword?: string };

  if (!code || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    throw new HttpsError("invalid-argument", "인증번호를 입력해주세요.");
  }
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new HttpsError("invalid-argument", "비밀번호는 8자 이상이어야 합니다.");
  }
  if (newPassword.length > 64) {
    throw new HttpsError("invalid-argument", "비밀번호는 64자 이하여야 합니다.");
  }
  if (newPassword === INITIAL_PASSWORD) {
    throw new HttpsError("invalid-argument", `초기 비밀번호(${INITIAL_PASSWORD})는 새 비밀번호로 쓸 수 없습니다.`);
  }

  const ref = admin.firestore().collection("passwordResets").doc(studentId);
  // 예전에는 트랜잭션 없이 읽고 대조해서 동시 요청으로 5회 제한을 넘길 수 있었다 — 공통 검사로 바꾼다.
  await checkEmailCode(ref, code, false);

  // 학생명단에 없는 학번이거나 이 학번에 묶인 다른 Auth 계정이면, 메일 인증을 통과했더라도 바꾸지 않는다
  // (setStudentPassword가 authUid를 이 계정으로 묶어버리기 때문).
  const student = (await admin.firestore().collection("students").doc(studentId).get()).data();
  if (!student || (student.authUid && student.authUid !== request.auth!.uid)) {
    throw new HttpsError("permission-denied", "학생명단에 연결된 계정이 아닙니다. 061-750-5396으로 문의해주세요.");
  }

  // 예전에는 비밀번호만 바꾸고 기존 세션을 그대로 둬서, 초기 비밀번호로 미리 로그인해 둔 제3자가
  // 학생이 비밀번호를 바꾸는 순간 "활성 본인"이 되어 계좌를 덮어쓸 수 있었다 — 모든 세션을 끊는다.
  await setStudentPassword(request.auth!.uid, studentId, newPassword);
  // 인증번호만 지우고 재발송 제한 기록(lastSentAt·sendCount)은 남긴다.
  await ref.update({ codeHash: null, expiresAt: null });

  return { success: true };
});

// ---------------------------------------------------------------------------
// 비밀번호 찾기 (로그인 전) — 학번 입력 → 학교 메일 인증번호 확인 → 재설정 토큰
// 발급 → 새 비밀번호 설정의 3단계. 로그인 없이 호출되는 공개 함수라서, 남의
// 학번으로 메일 폭탄을 보내지 못하게 학번별로 재발송 간격/시간당 횟수를
// 제한한다. 인증번호·토큰은 해시로만 저장한다.
// ---------------------------------------------------------------------------
const RESET_RESEND_COOLDOWN_SECONDS = 60;
const RESET_MAX_SENDS_PER_HOUR = 5;
const RESET_TOKEN_TTL_MINUTES = 15;

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function hashesMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

/** 6자리 인증번호를 새로 만들어 ref 문서에 해시로 저장하고 평문을 돌려준다. 학번별 재발송
 *  간격(60초)·시간당 횟수(5회)를 넘으면 거부한다. extra는 문서에 함께 기록할 필드. */
async function issueEmailCode(
  ref: FirebaseFirestore.DocumentReference,
  extra: Record<string, unknown> = {}
): Promise<string> {
  const code = String(crypto.randomInt(100000, 1000000));
  const now = Date.now();
  await admin.firestore().runTransaction(async (tx) => {
    const prev = (await tx.get(ref)).data();
    const lastSentAt = (prev?.lastSentAt as FirebaseFirestore.Timestamp | undefined)?.toMillis() ?? 0;
    const windowStart = (prev?.windowStart as FirebaseFirestore.Timestamp | undefined)?.toMillis() ?? 0;
    const inWindow = now - windowStart < 60 * 60 * 1000;
    const sendCount = inWindow ? ((prev?.sendCount as number | undefined) ?? 0) : 0;

    const waitSeconds = Math.ceil((lastSentAt + RESET_RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000);
    if (waitSeconds > 0) {
      throw new HttpsError("resource-exhausted", `${waitSeconds}초 후에 다시 요청해주세요.`);
    }
    if (sendCount >= RESET_MAX_SENDS_PER_HOUR) {
      throw new HttpsError("resource-exhausted", "인증번호 요청 횟수를 초과했습니다. 1시간 후에 다시 시도해주세요.");
    }

    tx.set(ref, {
      codeHash: sha256(code),
      expiresAt: admin.firestore.Timestamp.fromMillis(now + CODE_TTL_MINUTES * 60 * 1000),
      attempts: 0,
      lastSentAt: admin.firestore.Timestamp.fromMillis(now),
      windowStart: admin.firestore.Timestamp.fromMillis(inWindow ? windowStart : now),
      sendCount: sendCount + 1,
      ...extra,
    });
  });
  return code;
}

/** 인증번호 메일을 학교 메일로 보낸다. title은 "비밀번호 찾기"처럼 용도를 나타내는 말. */
async function sendCodeEmail(to: string, code: string, opts: { title: string; note: string }): Promise<void> {
  const resend = new Resend(RESEND_API_KEY.value());
  await resend.emails.send({
    from: "A.U.R.A 마일리지 <aura@axlab.scnuai.com>",
    to,
    subject: `[A.U.R.A 마일리지] ${opts.title} 인증번호: ${code}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <p style="color:#1a56a8; font-weight:700; font-size:14px;">국립순천대학교 AI인재양성부트캠프사업단</p>
        <h1 style="font-size:20px;">A.U.R.A 마일리지 ${opts.title} 인증번호</h1>
        <p style="color:#555;">아래 인증번호를 ${opts.title} 화면에 입력해주세요. (${CODE_TTL_MINUTES}분간 유효)</p>
        <p style="font-size:32px; font-weight:800; letter-spacing:6px; color:#1a56a8; margin:24px 0;">${code}</p>
        <p style="color:#999; font-size:12px;">${opts.note}</p>
      </div>
    `,
  });
}

/** ref 문서에 저장된 인증번호와 대조한다. 틀리면 시도 횟수를 올리고 오류를 던진다(5회 초과 시 잠금).
 *  consume이면 맞았을 때 인증번호를 지워 다시 쓸 수 없게 한다. */
async function checkEmailCode(ref: FirebaseFirestore.DocumentReference, code: string, consume: boolean): Promise<void> {
  const outcome = await admin.firestore().runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    if (!data?.codeHash) return "missing" as const;
    if (((data.attempts as number | undefined) ?? 0) >= MAX_ATTEMPTS) return "exhausted" as const;
    if ((data.expiresAt as FirebaseFirestore.Timestamp).toMillis() < Date.now()) return "expired" as const;
    // 대조하기 전에 같은 트랜잭션에서 시도 횟수부터 올린다 — 예전에는 틀렸을 때만 트랜잭션 밖에서 올려서,
    // 동시에 수십 건을 보내면 모두 "0회 시도"로 읽혀 5회 제한을 넘겨 대입할 수 있었다.
    const matched = hashesMatch(data.codeHash as string, sha256(code.trim()));
    tx.update(ref, {
      attempts: admin.firestore.FieldValue.increment(1),
      ...(matched && consume ? { codeHash: null, expiresAt: null } : {}),
    });
    return matched ? ("ok" as const) : ("mismatch" as const);
  });
  switch (outcome) {
    case "missing":
      throw new HttpsError("failed-precondition", "인증번호를 먼저 요청해주세요.");
    case "exhausted":
      await recordSecurityEvent("code_exhausted", ref.parent.id, { subject: ref.id });
      throw new HttpsError("resource-exhausted", "시도 횟수를 초과했습니다. 인증번호를 다시 요청해주세요.");
    case "expired":
      throw new HttpsError("deadline-exceeded", "인증번호가 만료되었습니다. 다시 요청해주세요.");
    case "mismatch":
      throw new HttpsError("invalid-argument", "인증번호가 일치하지 않습니다.");
  }
}

// 학교 메일 아이디(@ 앞부분) — 학번이거나 tetelong 같은 영문 아이디.
const LOGIN_LOCAL_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;

/** 로그인 화면에 입력하는 아이디(학번, tetelong, tetelong@s.scnu.ac.kr 모두 가능)를 로그인 이메일로
 *  바꾼다. 학생 계정은 모두 학교 메일 도메인이다. src/lib/auth/studentAuth.ts의 toLoginEmail과 같게 유지한다. */
function parseLoginEmail(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  const email = value.includes("@") ? value : `${value}@${STUDENT_EMAIL_DOMAIN}`;
  const [local, domain, ...rest] = email.split("@");
  if (rest.length > 0 || domain !== STUDENT_EMAIL_DOMAIN || !LOGIN_LOCAL_PATTERN.test(local)) {
    throw new HttpsError("invalid-argument", "학번 또는 학교 메일 아이디를 정확히 입력해주세요.");
  }
  return email;
}

/** 로그인 이메일의 Auth 계정이 학생명단의 학번에 정상적으로 묶여 있으면 {uid, studentId}를, 아니면
 *  null을 돌려준다(계정 없음·사용 중지·승인 대기·다른 계정에 묶인 학번). 학번은 커스텀 클레임이 있으면
 *  그 값, 없으면 이메일 앞부분이다 — requireStudentAuth와 같은 규칙. */
async function findStudentAccount(email: string): Promise<{ uid: string; studentId: string } | null> {
  let user: admin.auth.UserRecord;
  try {
    user = await admin.auth().getUserByEmail(email);
  } catch (err) {
    if ((err as { code?: string }).code === "auth/user-not-found") return null;
    throw err;
  }
  if (user.disabled) return null;
  const claim = user.customClaims?.studentId;
  const studentId = typeof claim === "string" && claim ? claim : studentIdFromEmail(email);
  const data = (await admin.firestore().collection("students").doc(studentId).get()).data();
  if (!data || (data.authUid && data.authUid !== user.uid)) return null;
  return { uid: user.uid, studentId };
}

/** 비밀번호 찾기 요청의 아이디 — 예전 화면은 studentId로 보낸다. */
function loginIdFrom(data: unknown): unknown {
  const d = (data ?? {}) as { loginId?: unknown; studentId?: unknown };
  return d.loginId ?? d.studentId;
}

/** 비밀번호 찾기 1단계: 로그인 아이디로 계정을 확인하고 그 학교 메일로 인증번호를 보낸다. */
export const requestPasswordResetCode = onCall({ secrets: [RESEND_API_KEY, RECAPTCHA_SECRET_KEY] }, async (request) => {
  const email = parseLoginEmail(loginIdFrom(request.data));
  // 학번별 재발송 제한과 별개로, 한 IP가 여러 학번에 메일을 뿌리지 못하게 막는다.
  await enforceRateLimit(request, "requestPasswordResetCode", 20, 10 * 60);

  // 응답의 메일 주소는 입력한 아이디에서 만든 것이라 계정에 대해 아무것도 알려주지 않는다.
  const response = {
    sentTo: email,
    expiresInMinutes: CODE_TTL_MINUTES,
    resendCooldownSeconds: RESET_RESEND_COOLDOWN_SECONDS,
  };

  // 예전에는 계정이 없으면 not-found를 돌려줘서 학번을 대입해 가입 여부를 알아낼 수 있었다 —
  // 계정 유무와 상관없이 같은 응답을 주고, 실제 메일은 계정이 있을 때만 보낸다.
  const account = await findStudentAccount(email);
  if (!account) return response;

  const code = await issueEmailCode(admin.firestore().collection("passwordResetRequests").doc(account.studentId), {
    tokenHash: null,
    tokenExpiresAt: null,
  });
  await sendCodeEmail(email, code, {
    title: "비밀번호 찾기",
    note: "본인이 요청하지 않았다면 이 메일을 무시해주세요. 비밀번호는 변경되지 않습니다.",
  });

  return response;
});

/** 비밀번호 찾기 2단계: 인증번호를 확인하고, 맞으면 비밀번호 재설정용 1회성 토큰을 발급한다. */
export const verifyPasswordResetCode = onCall(async (request) => {
  const { code } = request.data as { code?: unknown };
  const email = parseLoginEmail(loginIdFrom(request.data));
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    throw new HttpsError("invalid-argument", "6자리 인증번호를 입력해주세요.");
  }
  const account = await findStudentAccount(email);
  if (!account) throw new HttpsError("failed-precondition", "인증번호를 먼저 요청해주세요.");

  const ref = admin.firestore().collection("passwordResetRequests").doc(account.studentId);
  const resetToken = crypto.randomBytes(32).toString("hex");

  const outcome = await admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    if (!data?.codeHash) return "missing" as const;
    if (((data.attempts as number | undefined) ?? 0) >= MAX_ATTEMPTS) return "exhausted" as const;
    if ((data.expiresAt as FirebaseFirestore.Timestamp).toMillis() < Date.now()) return "expired" as const;
    // checkEmailCode와 같이 대조 전에 시도 횟수를 같은 트랜잭션에서 올린다(동시 대입 차단).
    if (!hashesMatch(data.codeHash as string, sha256(code.trim()))) {
      tx.update(ref, { attempts: admin.firestore.FieldValue.increment(1) });
      return "mismatch" as const;
    }

    tx.update(ref, {
      attempts: admin.firestore.FieldValue.increment(1),
      codeHash: null,
      tokenHash: sha256(resetToken),
      tokenExpiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000),
    });
    return "ok" as const;
  });

  switch (outcome) {
    case "missing":
      throw new HttpsError("failed-precondition", "인증번호를 먼저 요청해주세요.");
    case "exhausted":
      await recordSecurityEvent("code_exhausted", "passwordResetRequests", { request, subject: account.studentId });
      throw new HttpsError("resource-exhausted", "시도 횟수를 초과했습니다. 인증번호를 다시 요청해주세요.");
    case "expired":
      throw new HttpsError("deadline-exceeded", "인증번호가 만료되었습니다. 다시 요청해주세요.");
    case "mismatch":
      throw new HttpsError("invalid-argument", "인증번호가 일치하지 않습니다.");
  }

  return { resetToken, expiresInMinutes: RESET_TOKEN_TTL_MINUTES };
});

/** 비밀번호 찾기 3단계: 인증 완료 토큰으로 새 비밀번호를 설정한다. 기존 로그인
 * 세션은 모두 만료시킨다. */
export const resetPasswordWithToken = onCall(async (request) => {
  const { resetToken, newPassword } = request.data as { resetToken?: unknown; newPassword?: unknown };
  const email = parseLoginEmail(loginIdFrom(request.data));
  if (typeof resetToken !== "string" || !/^[0-9a-f]{64}$/.test(resetToken)) {
    throw new HttpsError("invalid-argument", "인증 정보가 올바르지 않습니다. 처음부터 다시 진행해주세요.");
  }
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new HttpsError("invalid-argument", "비밀번호는 8자 이상이어야 합니다.");
  }
  if (newPassword.length > 64) {
    throw new HttpsError("invalid-argument", "비밀번호는 64자 이하여야 합니다.");
  }
  if (newPassword === INITIAL_PASSWORD) {
    throw new HttpsError("invalid-argument", `초기 비밀번호(${INITIAL_PASSWORD})는 새 비밀번호로 쓸 수 없습니다.`);
  }

  const account = await findStudentAccount(email);
  if (!account) {
    throw new HttpsError("failed-precondition", "인증 시간이 만료되었습니다. 처음부터 다시 진행해주세요.");
  }

  const ref = admin.firestore().collection("passwordResetRequests").doc(account.studentId);
  const valid = await admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    if (!data?.tokenHash || !data.tokenExpiresAt) return false;
    if ((data.tokenExpiresAt as FirebaseFirestore.Timestamp).toMillis() < Date.now()) return false;
    if (!hashesMatch(data.tokenHash as string, sha256(resetToken))) return false;
    // 토큰은 1회용 — 비밀번호 변경 전에 먼저 소모시킨다. 재발송 제한 기록은 남긴다.
    tx.update(ref, { tokenHash: null, tokenExpiresAt: null });
    return true;
  });
  if (!valid) {
    throw new HttpsError("failed-precondition", "인증 시간이 만료되었습니다. 처음부터 다시 진행해주세요.");
  }

  await setStudentPassword(account.uid, account.studentId, newPassword);

  return { success: true };
});

/** 관리자가 학생 등록 신청을 승인하면 Firebase Auth 계정(초기 비밀번호 INITIAL_PASSWORD)과
 * Firestore 학생 문서를 함께 생성한다. */
export const approveStudentRegistration = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const { requestId } = request.data as { requestId?: string };
  if (!isDocId(requestId)) throw new HttpsError("invalid-argument", "requestId가 필요합니다.");

  const reqRef = admin.firestore().collection("studentRegistrationRequests").doc(requestId);
  const reqSnap = await reqRef.get();
  if (!reqSnap.exists) throw new HttpsError("not-found", "신청 내역을 찾을 수 없습니다.");
  const reg = reqSnap.data()!;
  // 이미 처리된 신청을 다시 승인하면 그사이 비밀번호를 바꾼 학생 문서가 초기 비밀번호 상태로 덮어써진다.
  if (reg.status !== "검토중") throw new HttpsError("failed-precondition", "이미 처리된 신청입니다.");
  if (!isDocId(reg.studentId)) throw new HttpsError("failed-precondition", "신청 내역의 학번이 올바르지 않습니다.");

  const email = toStudentEmail(reg.studentId);
  let uid: string;
  try {
    uid = (await admin.auth().createUser({ email, password: INITIAL_PASSWORD, displayName: reg.name })).uid;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== "auth/email-already-exists") throw err;
    uid = (await admin.auth().getUserByEmail(email)).uid;
  }

  await admin.firestore().collection("students").doc(reg.studentId).set({
    studentId: reg.studentId,
    name: reg.name,
    department: reg.department,
    isParticipating: reg.isParticipating,
    mustChangePassword: true,
    authUid: uid,
  });

  await reqRef.update({ status: "승인", processedAt: admin.firestore.FieldValue.serverTimestamp() });

  return { success: true };
});

// src/types/models.ts의 PARTICIPATING_DEPARTMENTS와 동일하게 유지한다.
const PARTICIPATING_DEPARTMENTS = ["인공지능공학전공", "전기공학전공", "전자공학전공"];

const REGISTER_ID_PATTERN = /^\d{6,10}$/;

/** 학생 등록 1단계: 입력한 학번의 학교 메일로 인증번호를 보낸다. 가입 여부와 상관없이 같은
 *  응답을 줘서, 이 함수로는 학번이 등록돼 있는지 알아낼 수 없다. */
export const requestRegistrationCode = onCall({ secrets: [RESEND_API_KEY, RECAPTCHA_SECRET_KEY] }, async (request) => {
  const raw = (request.data as { studentId?: unknown })?.studentId;
  const id = typeof raw === "string" ? raw.trim() : "";
  if (!REGISTER_ID_PATTERN.test(id)) throw new HttpsError("invalid-argument", "학번은 숫자 6~10자리로 입력해주세요.");
  // 학번별 재발송 제한과 별개로, 한 IP가 여러 학번에 메일을 뿌리지 못하게 막는다.
  await enforceRateLimit(request, "requestRegistrationCode", 20, 10 * 60);

  const email = toStudentEmail(id);
  const code = await issueEmailCode(admin.firestore().collection("registrationVerifications").doc(id));
  await sendCodeEmail(email, code, {
    title: "학생 등록",
    note: "본인이 요청하지 않았다면 이 메일을 무시해주세요. 인증번호 없이는 등록되지 않습니다.",
  });
  return { sentTo: email, expiresInMinutes: CODE_TTL_MINUTES, resendCooldownSeconds: RESET_RESEND_COOLDOWN_SECONDS };
});

/** 학생 등록 2단계 — 학교 메일 인증번호로 본인임을 확인한 뒤 바로 학번@s.scnu.ac.kr 계정을
 * 학생이 정한 비밀번호로 만든다(공용 초기 비밀번호를 거치지 않는다). 예전에는 인증 없이
 * 등록돼서 남의 학번을 엉뚱한 이름으로 선점하거나, existing/id-taken 응답 차이로 학번+이름
 * 일치 여부를 알아낼 수 있었다 — 이제 두 응답 모두 메일 인증을 통과해야만 받을 수 있다.
 *
 * - 새 학번: students 문서와 계정을 만든다 → created
 * - 이름이 같은 기존 학번: 아직 본인 인증 전(mustChangePassword)이면 이 비밀번호로 활성화
 *   → created, 이미 쓰던 계정이면 아무것도 바꾸지 않는다 → existing
 * - 이름이 다른 기존 학번: 인증 없이 자가 등록된 채 한 번도 활성화되지 않은 문서(예전 방식의
 *   선점 등)면 메일 인증한 본인의 정보로 바로잡는다 → created, 그 외(관리자 명단·활성 계정)는
 *   바꾸지 않는다 → id-taken
 *
 * 기존 이름 등 원본 데이터는 돌려주지 않는다. 모든 시도는 studentRegistrationLogs에 결과와 함께
 * 남겨 관리자 화면에서 볼 수 있다. */
export const registerStudent = onCall({ secrets: [RECAPTCHA_SECRET_KEY] }, async (request) => {
  const { studentId, name, department, code, newPassword } = request.data as {
    studentId?: string;
    name?: string;
    department?: string;
    code?: unknown;
    newPassword?: unknown;
  };
  const id = typeof studentId === "string" ? studentId.trim() : "";
  const trimmedName = typeof name === "string" ? name.trim() : "";
  const trimmedDept = typeof department === "string" ? department.trim() : "";
  if (!REGISTER_ID_PATTERN.test(id)) throw new HttpsError("invalid-argument", "학번은 숫자 6~10자리로 입력해주세요.");
  if (!trimmedName || trimmedName.length > 30) throw new HttpsError("invalid-argument", "이름을 올바르게 입력해주세요.");
  if (!trimmedDept || trimmedDept.length > 50) throw new HttpsError("invalid-argument", "학과를 올바르게 입력해주세요.");
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    throw new HttpsError("invalid-argument", "6자리 인증번호를 입력해주세요.");
  }
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new HttpsError("invalid-argument", "비밀번호는 8자 이상이어야 합니다.");
  }
  if (newPassword.length > 64) {
    throw new HttpsError("invalid-argument", "비밀번호는 64자 이하여야 합니다.");
  }
  if (newPassword === INITIAL_PASSWORD) {
    throw new HttpsError("invalid-argument", `초기 비밀번호(${INITIAL_PASSWORD})는 새 비밀번호로 쓸 수 없습니다.`);
  }
  await enforceRateLimit(request, "registerStudent", 30, 10 * 60);

  const db = admin.firestore();
  const verificationRef = db.collection("registrationVerifications").doc(id);
  // 결과가 id-taken·existing이면 인증번호를 남겨둬서, 이름 오타를 고쳐 바로 다시 시도할 수 있게 한다.
  await checkEmailCode(verificationRef, code, false);

  const studentRef = db.collection("students").doc(id);
  const isParticipating = PARTICIPATING_DEPARTMENTS.includes(trimmedDept);
  const email = toStudentEmail(id);

  // 관리자 "학생 등록 신청" 화면의 등록 시도 기록 — 결과와 상관없이 매번 남긴다.
  // registeredName은 이름 불일치일 때만, 관리자가 누구 이름으로 등록돼 있는지 비교할 수 있게 저장한다.
  async function writeLog(result: "created" | "existing" | "id-taken" | "failed", registeredName?: string) {
    await db.collection("studentRegistrationLogs").add({
      studentId: id,
      name: trimmedName,
      department: trimmedDept,
      isParticipating,
      result,
      ...(registeredName !== undefined ? { registeredName } : {}),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  let replacedName: string | undefined;
  try {
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(studentRef);
      const data = snap.data();
      const profile = { studentId: id, name: trimmedName, department: trimmedDept, isParticipating };
      if (!snap.exists) {
        // 비밀번호는 아래에서 계정을 만든 뒤 setStudentPassword가 활성화한다 — 그 전에 실패하면 지운다.
        tx.set(studentRef, { ...profile, mustChangePassword: true, selfRegistered: true });
        return { status: "created", isNew: true } as const;
      }
      const registeredName = String(data?.name ?? "").trim();
      // 학번 메일이 아닌 학교 메일 아이디로 전환된 학번은 그 계정만 쓴다 — 학번 메일 인증으로 다시
      // 활성화하면 authUid가 학번 메일 계정으로 바뀌어 그 학생의 계정을 빼앗게 된다.
      if (data?.loginEmail) {
        return registeredName === trimmedName ? ({ status: "existing" } as const) : ({ status: "id-taken", registeredName } as const);
      }
      const unverified = data?.mustChangePassword === true;
      if (registeredName === trimmedName) {
        return unverified ? ({ status: "created", isNew: false } as const) : ({ status: "existing" } as const);
      }
      if (unverified && data?.selfRegistered === true) {
        tx.set(studentRef, { ...profile, selfRegistered: true }, { merge: true });
        return { status: "created", isNew: false, registeredName } as const;
      }
      return { status: "id-taken", registeredName } as const;
    });
    if (result.status === "existing") {
      await writeLog("existing");
      return { status: "existing" as const };
    }
    if (result.status === "id-taken") {
      await writeLog("id-taken", result.registeredName);
      return { status: "id-taken" as const };
    }

    try {
      let uid: string;
      try {
        uid = (await admin.auth().createUser({ email, password: newPassword, displayName: trimmedName })).uid;
      } catch (err) {
        if ((err as { code?: string }).code !== "auth/email-already-exists") throw err;
        uid = (await admin.auth().getUserByEmail(email)).uid;
      }
      // 이미 있던 계정(초기 비밀번호 상태)이면 비밀번호를 바꾸면서 그 계정의 기존 세션을 모두 끊는다.
      await setStudentPassword(uid, id, newPassword);
    } catch (err) {
      if (result.isNew) await studentRef.delete();
      throw err;
    }
    await verificationRef.update({ codeHash: null, expiresAt: null });
    // 선점된 이름을 바로잡은 경우 관리자가 알 수 있게 예전 이름을 함께 남긴다.
    replacedName = "registeredName" in result ? result.registeredName : undefined;
  } catch (err) {
    await writeLog("failed").catch(() => undefined);
    throw err;
  }

  await writeLog("created", replacedName);
  return { status: "created" as const };
});

// ---------------------------------------------------------------------------
// 학번 메일을 쓰지 않는 학생의 가입 신청 — 학교 메일(예: tetelong@s.scnu.ac.kr) 인증 → 이름·학번·
// 학과·비밀번호 입력 → 관리자 승인 후 로그인. 계정은 신청할 때 사용 중지(disabled) 상태로 만들어서
// 비밀번호를 따로 보관하지 않고, 승인할 때 학번 커스텀 클레임을 심고 활성화한다. 메일 인증으로
// 학교 메일 주인임을, 관리자 승인으로 그 사람이 그 학번의 학생임을 확인한다.
// ---------------------------------------------------------------------------

/** 학번 메일이 아닌 학교 메일 주소인지 확인해 소문자로 돌려준다. 숫자로만 된 아이디는 학번 메일이라
 *  일반 학생 등록으로 보낸다 — 클레임 없는 계정의 학번을 이메일 앞부분으로 판단하는 규칙과 겹치지 않게 한다. */
function parseAltSchoolEmail(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  const [local, domain, ...rest] = value.split("@");
  if (rest.length > 0 || domain !== STUDENT_EMAIL_DOMAIN || !LOGIN_LOCAL_PATTERN.test(local ?? "")) {
    throw new HttpsError("invalid-argument", `학교 메일 주소(@${STUDENT_EMAIL_DOMAIN})를 정확히 입력해주세요.`);
  }
  if (/^\d+$/.test(local)) {
    throw new HttpsError("invalid-argument", "학번 메일을 쓰는 학생은 일반 학생 등록을 이용해주세요.");
  }
  return value;
}

/** 메일 가입 신청 1단계: 입력한 학교 메일로 인증번호를 보낸다. 가입 여부와 상관없이 같은 응답을 준다. */
export const requestEmailAccountCode = onCall({ secrets: [RESEND_API_KEY, RECAPTCHA_SECRET_KEY] }, async (request) => {
  const email = parseAltSchoolEmail((request.data as { email?: unknown })?.email);
  // 메일별 재발송 제한과 별개로, 한 IP가 여러 주소에 메일을 뿌리지 못하게 막는다.
  await enforceRateLimit(request, "requestEmailAccountCode", 20, 10 * 60);

  const code = await issueEmailCode(admin.firestore().collection("emailAccountVerifications").doc(email));
  await sendCodeEmail(email, code, {
    title: "가입 신청",
    note: "본인이 요청하지 않았다면 이 메일을 무시해주세요. 인증번호 없이는 신청되지 않습니다.",
  });
  return { sentTo: email, expiresInMinutes: CODE_TTL_MINUTES, resendCooldownSeconds: RESET_RESEND_COOLDOWN_SECONDS };
});

/** 메일 가입 신청 2단계: 인증번호가 맞으면 사용 중지 상태의 계정(학생이 정한 비밀번호)과
 *  emailAccountRequests/{uid} 신청 문서를 만든다. 승인 전까지는 로그인되지 않는다. 학생명단은
 *  승인할 때만 바뀐다. 승인 전에 다시 신청하면 신청 내용과 비밀번호를 새로 바꾼다. */
export const submitEmailAccountRequest = onCall({ secrets: [RECAPTCHA_SECRET_KEY] }, async (request) => {
  const { studentId, name, department, code, newPassword } = request.data as {
    studentId?: unknown;
    name?: unknown;
    department?: unknown;
    code?: unknown;
    newPassword?: unknown;
  };
  const email = parseAltSchoolEmail((request.data as { email?: unknown })?.email);
  const id = typeof studentId === "string" ? studentId.trim() : "";
  const trimmedName = typeof name === "string" ? name.trim() : "";
  const trimmedDept = typeof department === "string" ? department.trim() : "";
  if (!REGISTER_ID_PATTERN.test(id)) throw new HttpsError("invalid-argument", "학번은 숫자 6~10자리로 입력해주세요.");
  if (!trimmedName || trimmedName.length > 30) throw new HttpsError("invalid-argument", "이름을 올바르게 입력해주세요.");
  if (!trimmedDept || trimmedDept.length > 50) throw new HttpsError("invalid-argument", "학과를 올바르게 입력해주세요.");
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    throw new HttpsError("invalid-argument", "6자리 인증번호를 입력해주세요.");
  }
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new HttpsError("invalid-argument", "비밀번호는 8자 이상이어야 합니다.");
  }
  if (newPassword.length > 64) {
    throw new HttpsError("invalid-argument", "비밀번호는 64자 이하여야 합니다.");
  }
  if (newPassword === INITIAL_PASSWORD) {
    throw new HttpsError("invalid-argument", `초기 비밀번호(${INITIAL_PASSWORD})는 새 비밀번호로 쓸 수 없습니다.`);
  }
  await enforceRateLimit(request, "submitEmailAccountRequest", 30, 10 * 60);

  const db = admin.firestore();
  const verificationRef = db.collection("emailAccountVerifications").doc(email);
  // 계정 상태(이미 가입됨 등)는 메일 인증을 통과한 사람에게만 알려준다.
  await checkEmailCode(verificationRef, code, false);

  let existing: admin.auth.UserRecord | null = null;
  try {
    existing = await admin.auth().getUserByEmail(email);
  } catch (err) {
    if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
  }

  let uid: string;
  if (existing) {
    if (!existing.disabled) {
      throw new HttpsError("already-exists", "이미 가입된 메일입니다. 로그인하거나 비밀번호 찾기를 이용해주세요.");
    }
    const prev = (await db.collection("emailAccountRequests").doc(existing.uid).get()).data();
    if (prev?.status !== "검토중") {
      throw new HttpsError("failed-precondition", "사용이 중지된 계정입니다. 061-750-5396으로 문의해주세요.");
    }
    await admin.auth().updateUser(existing.uid, { password: newPassword, displayName: trimmedName });
    uid = existing.uid;
  } else {
    uid = (
      await admin.auth().createUser({
        email,
        emailVerified: true,
        password: newPassword,
        displayName: trimmedName,
        disabled: true,
      })
    ).uid;
  }

  await db.collection("emailAccountRequests").doc(uid).set({
    uid,
    email,
    studentId: id,
    name: trimmedName,
    department: trimmedDept,
    isParticipating: PARTICIPATING_DEPARTMENTS.includes(trimmedDept),
    status: "검토중",
    requestedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await verificationRef.update({ codeHash: null, expiresAt: null });
  return { status: "pending" as const };
});

function parseRequestId(raw: unknown): string {
  if (typeof raw !== "string" || !/^[A-Za-z0-9]{1,128}$/.test(raw)) {
    throw new HttpsError("invalid-argument", "requestId가 필요합니다.");
  }
  return raw;
}

/** 관리자가 메일 가입 신청을 승인한다: 계정에 학번 클레임을 심고, 학생명단에 이 계정을 본인으로
 *  묶은 뒤(없는 학번이면 신청 정보로 새로 추가 — 있으면 명단의 이름·학과는 그대로 둔다) 계정을
 *  활성화한다. 학생이 신청 때 직접 정한 비밀번호라 바로 이용할 수 있다. 이 학번에 묶여 있던 예전
 *  계정(학번 메일 계정 등)은 사용 중지하고 세션을 끊는다. */
export const approveEmailAccountRequest = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const requestId = parseRequestId((request.data as { requestId?: unknown })?.requestId);
  const db = admin.firestore();
  const reqRef = db.collection("emailAccountRequests").doc(requestId);
  const req = (await reqRef.get()).data();
  if (!req) throw new HttpsError("not-found", "신청 내역을 찾을 수 없습니다.");
  if (req.status !== "검토중") throw new HttpsError("failed-precondition", "이미 처리된 신청입니다.");

  const uid = req.uid as string;
  const studentId = req.studentId as string;
  const user = await admin.auth().getUser(uid);
  if (user.email?.toLowerCase() !== req.email) {
    throw new HttpsError("failed-precondition", "신청한 메일과 계정 정보가 다릅니다.");
  }

  // 규칙·함수가 본인 학번을 이 클레임으로 판단하므로, 계정을 켜기 전에 먼저 심는다.
  await admin.auth().setCustomUserClaims(uid, { ...(user.customClaims ?? {}), studentId });

  const studentRef = db.collection("students").doc(studentId);
  const prevUid = await db.runTransaction(async (tx) => {
    const snap = await tx.get(studentRef);
    const binding = { authUid: uid, loginEmail: req.email, mustChangePassword: false, passwordChangedAt: nowSeconds() };
    if (snap.exists) {
      tx.set(studentRef, binding, { merge: true });
      return snap.data()?.authUid as string | undefined;
    }
    tx.set(studentRef, {
      studentId,
      name: req.name,
      department: req.department,
      isParticipating: req.isParticipating,
      selfRegistered: true,
      ...binding,
    });
    return undefined;
  });

  await admin.auth().updateUser(uid, { disabled: false });
  if (prevUid && prevUid !== uid) {
    try {
      await admin.auth().updateUser(prevUid, { disabled: true });
      await admin.auth().revokeRefreshTokens(prevUid);
    } catch (err) {
      if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
    }
  }

  await reqRef.update({
    status: "승인",
    processedAt: admin.firestore.FieldValue.serverTimestamp(),
    processedBy: request.auth!.uid,
  });
  return { success: true };
});

/** 관리자가 메일 가입 신청을 반려한다. 승인 전(사용 중지) 계정은 지워서 같은 메일로 다시 신청할 수 있게 한다. */
export const rejectEmailAccountRequest = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const { requestId: rawId, note } = request.data as { requestId?: unknown; note?: unknown };
  const requestId = parseRequestId(rawId);
  const reqRef = admin.firestore().collection("emailAccountRequests").doc(requestId);
  const req = (await reqRef.get()).data();
  if (!req) throw new HttpsError("not-found", "신청 내역을 찾을 수 없습니다.");
  if (req.status !== "검토중") throw new HttpsError("failed-precondition", "이미 처리된 신청입니다.");

  try {
    const user = await admin.auth().getUser(req.uid as string);
    if (user.disabled) await admin.auth().deleteUser(user.uid);
  } catch (err) {
    if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
  }

  await reqRef.update({
    status: "반려",
    note: typeof note === "string" ? note.trim().slice(0, 200) : "",
    processedAt: admin.firestore.FieldValue.serverTimestamp(),
    processedBy: request.auth!.uid,
  });
  return { success: true };
});

/** 관리자가 학생을 탈퇴시키면 Firebase Auth 계정과 Firestore 학생 문서를 삭제한다.
 * 신청 이력(mileageApplications 등)은 감사 기록으로 남기기 위해 그대로 둔다. */
export const deleteStudent = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const { studentId } = request.data as { studentId?: unknown };
  if (!isDocId(studentId)) throw new HttpsError("invalid-argument", "studentId가 필요합니다.");

  // 학번 메일 계정과, 학교 메일 아이디로 전환·승인된 경우 학생 문서에 묶인 계정(authUid)을 함께 지운다.
  const studentRef = admin.firestore().collection("students").doc(studentId);
  const authUid = (await studentRef.get()).data()?.authUid as string | undefined;
  const uids = new Set<string>(authUid ? [authUid] : []);
  try {
    uids.add((await admin.auth().getUserByEmail(toStudentEmail(studentId))).uid);
  } catch (err) {
    if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
  }
  for (const uid of uids) {
    try {
      await admin.auth().deleteUser(uid);
    } catch (err) {
      if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
    }
  }

  await studentRef.delete();

  return { success: true };
});

/** 학생이 장학금 수령용 계좌를 등록/수정한다. 계좌번호는 여기서만 암호화되고
 * (Firestore에는 암호문과 마지막 4자리만 저장), 이후 이 값이 평문으로 다시
 * 클라이언트에 내려가는 일은 없다 — 바꾸려면 처음부터 다시 입력해야 한다.
 * 저장할 때마다 학교 메일로 알림을 보내, 본인이 하지 않은 계좌 변경을 바로 알아챌 수 있게 한다. */
export const saveBankAccount = onCall({ secrets: [BANK_ACCOUNT_ENC_KEY, RESEND_API_KEY] }, async (request) => {
  const studentId = await requireActiveStudent(request.auth);
  const { bankName, accountHolder, accountNumber } = request.data as {
    bankName?: string;
    accountHolder?: string;
    accountNumber?: string;
  };

  const trimmedBank = (bankName ?? "").trim();
  const trimmedHolder = (accountHolder ?? "").trim();
  const digitsOnly = (accountNumber ?? "").replace(/[^0-9]/g, "");

  // 은행명·예금주는 관리자가 지급 처리용으로 내려받는 엑셀 셀에 그대로 들어간다
  // (src/lib/excel/sanitizeCell.ts가 내보내기 시점에도 한 번 더 방어한다) —
  // 스프레드시트가 수식으로 해석하는 선행 문자(=+-@)는 애초에 저장을 막는다.
  const FORMULA_LEADING_CHAR = /^[=+\-@]/;
  if (!trimmedBank || trimmedBank.length > 30 || FORMULA_LEADING_CHAR.test(trimmedBank)) {
    throw new HttpsError("invalid-argument", "은행명을 올바르게 입력해주세요.");
  }
  if (!trimmedHolder || trimmedHolder.length > 30 || FORMULA_LEADING_CHAR.test(trimmedHolder)) {
    throw new HttpsError("invalid-argument", "예금주명을 올바르게 입력해주세요.");
  }
  if (digitsOnly.length < 8 || digitsOnly.length > 20) {
    throw new HttpsError("invalid-argument", "계좌번호는 숫자 8~20자리여야 합니다.");
  }

  const accountNumberEnc = encryptSecret(digitsOnly, BANK_ACCOUNT_ENC_KEY.value());
  const accountNumberLast4 = digitsOnly.slice(-4);

  await admin.firestore().collection("bankAccounts").doc(studentId).set({
    studentId,
    bankName: trimmedBank,
    accountHolder: trimmedHolder,
    accountNumberLast4,
    accountNumberEnc,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  // 알림 메일 실패가 계좌 저장 자체를 실패로 만들지는 않는다. 메일에는 학생이 입력한 문자열 없이
  // 계좌 끝 4자리만 넣는다.
  try {
    const savedAt = new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date());
    await new Resend(RESEND_API_KEY.value()).emails.send({
      from: "A.U.R.A 마일리지 <aura@axlab.scnuai.com>",
      to: request.auth!.token.email as string,
      subject: "[A.U.R.A 마일리지] 장학금 수령 계좌가 등록·변경되었습니다",
      html: `
        <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
          <p style="color:#1a56a8; font-weight:700; font-size:14px;">국립순천대학교 AI인재양성부트캠프사업단</p>
          <h1 style="font-size:20px;">장학금 수령 계좌 등록·변경 알림</h1>
          <p style="color:#555;">${savedAt}에 끝자리 <strong>${accountNumberLast4}</strong> 계좌가 장학금 수령 계좌로 저장되었습니다.</p>
          <p style="color:#999; font-size:12px;">본인이 변경하지 않았다면 즉시 비밀번호를 변경하고 061-750-5396으로 문의해주세요.</p>
        </div>
      `,
    });
  } catch (err) {
    console.error("bank account notification failed", err);
  }

  return { success: true, last4: accountNumberLast4 };
});

/** 관리자가 지급 관리에서 선택한 학생들의 계좌정보를 엑셀로 내보낼 때, 그 순간에만
 * 서버에서 복호화해 반환한다. 호출할 때마다 누가 어떤 학번들을 조회했는지
 * bankAccountExportLogs에 감사 기록을 남긴다. */
export const exportBankAccountsForPayment = onCall({ secrets: [BANK_ACCOUNT_ENC_KEY] }, async (request) => {
  await requireAdminAuth(request.auth);
  const { studentIds } = request.data as { studentIds?: string[] };

  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    throw new HttpsError("invalid-argument", "studentIds가 필요합니다.");
  }
  if (studentIds.length > MAX_EXPORT_BATCH) {
    throw new HttpsError("invalid-argument", `한 번에 최대 ${MAX_EXPORT_BATCH}명까지 내보낼 수 있습니다.`);
  }
  if (!studentIds.every(isDocId)) {
    throw new HttpsError("invalid-argument", "studentIds 형식이 올바르지 않습니다.");
  }

  const db = admin.firestore();
  const refs = studentIds.map((id) => db.collection("bankAccounts").doc(id));
  const snaps = await db.getAll(...refs);

  const key = BANK_ACCOUNT_ENC_KEY.value();
  const accounts: Record<string, { bankName: string; accountHolder: string; accountNumber: string }> = {};
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const data = snap.data()!;
    accounts[snap.id] = {
      bankName: data.bankName,
      accountHolder: data.accountHolder,
      accountNumber: decryptSecret(data.accountNumberEnc, key),
    };
  }

  await db.collection("bankAccountExportLogs").add({
    adminUid: request.auth!.uid,
    adminEmail: request.auth?.token.email ?? null,
    studentIds,
    matchedCount: Object.keys(accounts).length,
    exportedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { accounts };
});

/** 학생 관리 화면에서 "계좌등록 여부"만 표시하기 위한 조회. select()로 필드 없이
 * 문서 ID만 가져오므로 은행명·예금주·계좌번호(암호문 포함) 그 무엇도 응답에
 * 실리지 않는다 — 등록했는지 여부만 알 수 있다. */
export const listBankAccountStudentIds = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const snap = await admin.firestore().collection("bankAccounts").select().get();
  return { studentIds: snap.docs.map((d) => d.id) };
});

const PHONE_PATTERN = /^01[016789]\d{7,8}$/;

/** "01012345678" → "010-****-5678". 표시용 마스킹 값만 평문으로 남긴다. */
function maskPhone(digits: string): string {
  return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}

/** 전화번호 암호문을 복호화한다. 키 분리 전(계좌번호 키로 암호화된) 값이 남아 있으면 예전 키로
 *  한 번 더 시도한다 — scripts/migrate-phone-encryption-key.mjs로 모두 다시 암호화한 뒤에도
 *  배포 사이에 예전 함수가 쓴 값이 있을 수 있어 남겨둔다. */
function decryptPhone(payload: string): string {
  try {
    return decryptSecret(payload, PHONE_ENC_KEY.value());
  } catch {
    return decryptSecret(payload, BANK_ACCOUNT_ENC_KEY.value());
  }
}

/** 학생이 마이페이지에서 휴대전화번호를 등록/수정한다. 계좌번호와 같은 방식으로
 * 여기서만 암호화되고(전화번호 전용 키 PHONE_ENC_KEY), Firestore에는 암호문과
 * 마스킹된 표시값만 저장된다. 전화번호는 students 문서가 아니라 studentContacts에 분리한다. */
export const savePhoneNumber = onCall({ secrets: [PHONE_ENC_KEY] }, async (request) => {
  const studentId = await requireActiveStudent(request.auth);
  const { phone } = request.data as { phone?: string };
  const digitsOnly = (phone ?? "").replace(/[^0-9]/g, "");

  if (!PHONE_PATTERN.test(digitsOnly)) {
    throw new HttpsError("invalid-argument", "휴대전화번호를 올바르게 입력해주세요.");
  }

  const phoneMasked = maskPhone(digitsOnly);
  await admin
    .firestore()
    .collection("studentContacts")
    .doc(studentId)
    .set({
      studentId,
      phoneMasked,
      phoneEnc: encryptSecret(digitsOnly, PHONE_ENC_KEY.value()),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

  return { success: true, phoneMasked };
});

/** 로그인한 학생 본인의 휴대전화번호를 복호화해 돌려준다 — 프로그램 신청 창의 연락처
 * 자동 입력용. 학번은 요청 값이 아니라 로그인 토큰에서만 꺼내므로 남의 번호는 조회할 수 없다. */
export const getMyPhoneNumber = onCall({ secrets: [PHONE_ENC_KEY, BANK_ACCOUNT_ENC_KEY] }, async (request) => {
  const studentId = await requireActiveStudent(request.auth);
  const snap = await admin.firestore().collection("studentContacts").doc(studentId).get();
  if (!snap.exists) return { phone: null };
  return { phone: decryptPhone(snap.data()!.phoneEnc) };
});

/** 학생 관리 화면에서 "전화번호 등록 여부"만 표시하기 위한 조회 — 문서 ID만 내려간다. */
export const listPhoneStudentIds = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const snap = await admin.firestore().collection("studentContacts").select().get();
  return { studentIds: snap.docs.map((d) => d.id) };
});

type StudentPrivateField = "phone" | "bank";

/** 관리자가 학생 관리에서 학생정보 엑셀을 내려받을 때, 개인정보 항목(휴대전화번호·
 * 계좌정보)을 고른 경우에만 그 순간 서버에서 복호화해 반환한다. 어떤 항목을 어떤
 * 학번들에 대해 조회했는지 studentInfoExportLogs에 감사 기록을 남긴다. */
export const exportStudentPrivateInfo = onCall({ secrets: [PHONE_ENC_KEY, BANK_ACCOUNT_ENC_KEY] }, async (request) => {
  await requireAdminAuth(request.auth);
  const { studentIds, fields } = request.data as { studentIds?: string[]; fields?: StudentPrivateField[] };

  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    throw new HttpsError("invalid-argument", "studentIds가 필요합니다.");
  }
  if (studentIds.length > MAX_EXPORT_BATCH) {
    throw new HttpsError("invalid-argument", `한 번에 최대 ${MAX_EXPORT_BATCH}명까지 내보낼 수 있습니다.`);
  }
  if (!studentIds.every(isDocId)) {
    throw new HttpsError("invalid-argument", "studentIds 형식이 올바르지 않습니다.");
  }
  if (
    !Array.isArray(fields) ||
    fields.length === 0 ||
    !fields.every((f) => f === "phone" || f === "bank")
  ) {
    throw new HttpsError("invalid-argument", "fields 형식이 올바르지 않습니다.");
  }

  const db = admin.firestore();
  const key = BANK_ACCOUNT_ENC_KEY.value();
  const phones: Record<string, string> = {};
  const banks: Record<string, { bankName: string; accountHolder: string; accountNumber: string }> = {};

  if (fields.includes("phone")) {
    const snaps = await db.getAll(...studentIds.map((id) => db.collection("studentContacts").doc(id)));
    for (const snap of snaps) {
      if (!snap.exists) continue;
      phones[snap.id] = decryptPhone(snap.data()!.phoneEnc);
    }
  }
  if (fields.includes("bank")) {
    const snaps = await db.getAll(...studentIds.map((id) => db.collection("bankAccounts").doc(id)));
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data()!;
      banks[snap.id] = {
        bankName: data.bankName,
        accountHolder: data.accountHolder,
        accountNumber: decryptSecret(data.accountNumberEnc, key),
      };
    }
  }

  await db.collection("studentInfoExportLogs").add({
    adminUid: request.auth!.uid,
    adminEmail: request.auth?.token.email ?? null,
    fields,
    studentIds,
    phoneCount: Object.keys(phones).length,
    bankCount: Object.keys(banks).length,
    exportedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { phones, banks };
});

/** 학생 등록 신청 화면에서, 아직 관리자 승인 전인 같은 학번의 신청이 이미
 * 접수돼있는지 미리 확인한다. studentRegistrationRequests는 개인정보라
 * Firestore 규칙상 관리자만 읽을 수 있어(get/list: if isAdmin()), 로그인
 * 전인 신청자가 직접 조회할 수 없다 — 이 함수가 Admin SDK로 대신 존재
 * 여부만(불리언) 확인해준다. 로그인이 필요 없는 공개 함수지만, students의
 * get: if true와 마찬가지로 studentId 하나당 참/거짓 하나만 노출되므로
 * 노출 범위가 좁다. */
export const hasPendingStudentRegistration = onCall({ secrets: [RECAPTCHA_SECRET_KEY] }, async (request) => {
  const { studentId } = request.data as { studentId?: string };
  if (!studentId || typeof studentId !== "string" || !studentId.trim()) {
    throw new HttpsError("invalid-argument", "studentId가 필요합니다.");
  }
  await enforceRateLimit(request, "hasPendingStudentRegistration", 60, 10 * 60);
  const snap = await admin
    .firestore()
    .collection("studentRegistrationRequests")
    .where("studentId", "==", studentId.trim())
    .where("status", "==", "검토중")
    .limit(1)
    .get();
  return { pending: !snap.empty };
});

/** 개인정보 동의 확인 화면(로그인 불필요)에서 호출한다. privacyConsents는
 * 동의자 명단 자체가 개인정보라 Firestore 규칙상 get/list 모두 관리자만
 * 허용되어 있다 — hasPendingStudentRegistration과 같은 이유로, 이 함수가
 * Admin SDK로 대신 조회해 "동의했는지" 여부(및 동의 시각)만 돌려주고 저장된
 * 이름 등 원본 데이터는 절대 그대로 내려주지 않는다. 이름까지 정확히
 * 일치해야 동의로 판단해서, 학번만 아는 사람이 남의 동의 여부를 알아낼 수
 * 없게 한다. */
export const checkPrivacyConsent = onCall({ secrets: [RECAPTCHA_SECRET_KEY] }, async (request) => {
  const { studentId, name } = request.data as { studentId?: string; name?: string };
  if (!studentId || typeof studentId !== "string" || !isDocId(studentId.trim())) {
    throw new HttpsError("invalid-argument", "학번이 필요합니다.");
  }
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new HttpsError("invalid-argument", "이름이 필요합니다.");
  }
  // 학번+이름이 맞는지 확인하는 데 쓰일 수 있어 대입 시도를 막는다.
  await enforceRateLimit(request, "checkPrivacyConsent", 30, 10 * 60);

  const snap = await admin.firestore().collection("privacyConsents").doc(studentId.trim()).get();
  const data = snap.data();
  if (data && String(data.name ?? "").trim() === name.trim()) {
    const consentedAt = typeof data.consentedAt === "number" ? data.consentedAt : null;
    return { consented: true, consentedAt, required: true };
  }

  // 사업단 개인정보 동의는 참여학과 학생에게만 필요하다 — 학생 명단상 비참여학과로
  // 확인되면(이름까지 일치할 때만) "동의 필요 없음"으로 알려준다.
  const studentSnap = await admin.firestore().collection("students").doc(studentId.trim()).get();
  const student = studentSnap.data();
  const required = !(
    student &&
    String(student.name ?? "").trim() === name.trim() &&
    student.isParticipating === false
  );
  return { consented: false, consentedAt: null, required };
});

/** 로그인한 학생의 계정 상태. students 문서는 이제 비밀번호를 바꾼(활성) 본인만 읽을 수 있어서 —
 *  예전에는 공용 초기 비밀번호로 로그인만 하면 남의 이름·학과를 볼 수 있었다 — 그 전 단계의
 *  학생 화면(비밀번호 변경 안내)은 이 함수로 상태만 받아간다. 이름 등 원본 데이터는 내려주지 않는다.
 *  - missing: 학생 문서가 없거나 다른 Auth 계정에 묶인 학번
 *  - stale: 비밀번호가 바뀌기 전에 로그인한 세션 — 다시 로그인해야 한다
 *  - mustChangePassword: 초기 비밀번호 상태
 *  - active: 정상 (students 문서를 직접 읽으면 된다) */
export const getMyAccountStatus = onCall(async (request) => {
  const studentId = requireStudentAuth(request.auth);
  const data = (await admin.firestore().collection("students").doc(studentId).get()).data();
  if (!data || (data.authUid && data.authUid !== request.auth!.uid)) return { status: "missing" as const };
  if (request.auth!.token.auth_time < ((data.passwordChangedAt as number | undefined) ?? 0)) {
    return { status: "stale" as const };
  }
  if (data.mustChangePassword === true) return { status: "mustChangePassword" as const, studentId };
  return { status: "active" as const };
});

/** 사이트 방문(id 없음)·프로그램 게시글(programId)·공지사항(announcementId) 조회수를 1 올린다. 예전에는
 *  규칙상 누구나 Firestore에 직접 +1을 무제한으로 쓸 수 있어 통계를 부풀릴 수 있었다 — 이제 클라이언트는
 *  쓰지 못하고 이 함수만 IP별 한도 안에서 올린다. 학교 와이파이처럼 여러 명이 한 IP를 쓰는 경우를 고려해
 *  넉넉히 잡고, 한도를 넘거나 비공개·없는 글이면 오류 없이 무시한다(통계일 뿐이라 화면을 막지 않는다). */
export const recordView = onCall(async (request) => {
  const { programId, announcementId } = (request.data ?? {}) as { programId?: unknown; announcementId?: unknown };
  const validId = (v: unknown) => v === undefined || (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v));
  if (!validId(programId)) throw new HttpsError("invalid-argument", "programId 형식이 올바르지 않습니다.");
  if (!validId(announcementId)) throw new HttpsError("invalid-argument", "announcementId 형식이 올바르지 않습니다.");
  const db = admin.firestore();
  // 통계 부풀리기 봇은 조용히 세지 않는다(오류를 내면 방문자 화면만 시끄러워진다).
  if (!(await appCheckPassed(request, "recordView"))) return { counted: false };

  if (typeof announcementId === "string") {
    if (!(await consumeRateLimit(request, "recordAnnouncementView", 300, 10 * 60))) return { counted: false };
    const ref = db.collection("announcements").doc(announcementId);
    if (!(await ref.get()).exists) return { counted: false };
    await ref.update({ viewCount: admin.firestore.FieldValue.increment(1) });
    return { counted: true };
  }

  if (typeof programId === "string") {
    if (!(await consumeRateLimit(request, "recordProgramView", 300, 10 * 60))) return { counted: false };
    const ref = db.collection("programs").doc(programId);
    const snap = await ref.get();
    if (snap.data()?.isPublished !== true) return { counted: false };
    await ref.update({ viewCount: admin.firestore.FieldValue.increment(1) });
    return { counted: true };
  }

  if (!(await consumeRateLimit(request, "recordVisit", 200, 10 * 60))) return { counted: false };
  // 방문 통계 문서 ID는 한국 날짜("YYYY-MM-DD") — en-CA 형식이 정확히 이 모양이다.
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  await db
    .collection("visitStats")
    .doc(date)
    .set({ count: admin.firestore.FieldValue.increment(1), updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  return { counted: true };
});

// ---------------------------------------------------------------------------
// 외부인(비로그인) 프로그램 신청 — 재학생 로그인 신청과 별개의 경로.
//
// 보안 설계
//  - 클라이언트는 externalProgramApplications에 직접 쓸 수 없다(규칙 write: false, 관리자 상태 변경만 허용).
//    신청·조회·취소는 모두 이 함수들이 Admin SDK로 처리하고, 모든 입력을 서버에서 다시 검증한다
//    (형식·길이·보기 목록·필수 문항, 공개 여부·외부인 허용·신청기간·정원은 서버 시각/DB 값 기준).
//  - 조회·취소는 이름 + 휴대전화번호 + 신청 때 정한 4자리 조회 비밀번호가 모두 맞아야 한다 — 이름과
//    번호만으로는 지인이 남의 신청을 보거나 취소할 수 있다. 비밀번호는 신청마다 무작위 salt를 붙인 scrypt
//    해시로만, 관리자도 읽을 수 없는 externalApplicantSecrets에 저장한다.
//  - 이름+번호는 HMAC(lookupKey)으로만 검색한다. 비밀번호가 틀리면 그 lookupKey에 실패 횟수를 쌓고,
//    1시간에 5회 틀리면 1시간 잠근다(4자리 대입 차단). IP별 호출 횟수 제한도 함께 건다.
//  - 신청 내역이 없을 때와 비밀번호가 틀렸을 때 같은 응답을 줘서 남의 신청 여부를 알아낼 수 없다.
//  - 조회 응답에는 연락처·이메일 등 입력한 개인정보를 다시 싣지 않는다.
//  - 연락처·이메일·팀원·추가 질문 응답은 외부인 전용 키(EXTERNAL_PII_ENC_KEY)로 AES-256-GCM 암호화해
//    privateEnc에 저장하고, 문서에는 마스킹 값만 평문으로 둔다. 관리자는 revealExternalApplicants로
//    필요할 때만 복호화해 보며, 그때마다 externalApplicantAccessLogs에 열람 기록이 남는다.
//  - 보유기간(회차 진행 종료 + 1년)이 지난 신청은 매일 자동 파기한다.
// ---------------------------------------------------------------------------

// 외부인 개인정보 전용 대칭키(base64, 32바이트) — 재학생 전화번호·계좌 키와 분리해 피해 범위를 나눈다.
const EXTERNAL_PII_ENC_KEY = defineSecret("EXTERNAL_PII_ENC_KEY");
const MAX_REVEAL_BATCH = 500;

const EXTERNAL_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
const EXTERNAL_LOOKUP_MAX_FAILURES = 5;
const EXTERNAL_LOOKUP_LOCK_MS = 60 * 60 * 1000;
const FIRESTORE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** 이름+번호로 만든 조회 키 — DB만 보고는 원래 이름·번호를 알아낼 수도, 대입해볼 수도 없다. */
function externalLookupKey(name: string, phone: string): string {
  return lookupKeyOf(name, phone, EXTERNAL_PII_ENC_KEY.value());
}

function tsMillis(v: unknown): number | null {
  return v instanceof admin.firestore.Timestamp ? v.toMillis() : null;
}

/** 외부인 신청 접수. 문서 ID를 프로그램·회차·조회키로 고정해 같은 사람의 같은 회차 중복 신청을 막고,
 *  정원 확인과 회차 카운터 +1을 한 트랜잭션에서 처리한다(재학생 신청과 같은 카운터를 공유). */
/** 외부인 신청서 파일 경로 — Storage 규칙상 관리자만 읽고 지울 수 있고, 아무도 직접 올릴 수 없다. */
function externalFilePrefix(appId: string): string {
  return `externalProgramApplications/${appId}/`;
}

async function deleteExternalFiles(appId: string): Promise<void> {
  await admin.storage().bucket().deleteFiles({ prefix: externalFilePrefix(appId) }).catch((err) => {
    console.error("external file delete failed", appId, err);
  });
}

// 신청서 파일(최대 20MB, base64로 약 27MB)을 함께 받으므로 메모리를 넉넉히 준다.
export const submitExternalApplication = onCall({ secrets: [EXTERNAL_PII_ENC_KEY, RECAPTCHA_SECRET_KEY], memory: "1GiB" }, async (request) => {
  const d = (request.data ?? {}) as Record<string, unknown>;
  if (typeof d.programId !== "string" || !FIRESTORE_ID_PATTERN.test(d.programId)) {
    throw new HttpsError("invalid-argument", "프로그램 정보가 올바르지 않습니다.");
  }
  if (typeof d.sessionId !== "string" || !FIRESTORE_ID_PATTERN.test(d.sessionId)) {
    throw new HttpsError("invalid-argument", "회차 정보가 올바르지 않습니다.");
  }
  if (d.privacyAgreed !== true) throw new HttpsError("invalid-argument", "개인정보 수집·이용에 동의해주세요.");
  const name = parseExternalName(d.name);
  const phone = parseExternalPhone(d.phone);
  const pin = parseExternalPin(d.pin);
  const email = parseExternalEmail(d.email);
  await enforceRateLimit(request, "submitExternalApplication", 20, 10 * 60);

  const db = admin.firestore();
  const programId = d.programId;
  const sessionId = d.sessionId;
  const programRef = db.collection("programs").doc(programId);
  const program = (await programRef.get()).data();
  const session = program?.sessions?.[sessionId] as Record<string, unknown> | undefined;
  if (!program || program.isPublished !== true || program.allowExternal !== true || !session) {
    throw new HttpsError("failed-precondition", "외부인 신청을 받지 않는 프로그램입니다.");
  }

  const routeOptions = Array.isArray(program.externalRouteOptions) ? (program.externalRouteOptions as string[]) : [];
  const route = parseExternalRoute(d.route, routeOptions);
  const isTeam = program.teamType === "팀";
  const teamName = isTeam ? cleanText(d.teamName, "팀명", 50, { required: true }) : "";
  const teamMembers = isTeam ? cleanText(d.teamMembers, "팀원", 1000, { required: true, multiline: true }) : "";
  // 재학생과 같은 신청 설문(formQuestions) + 외부인 추가 질문(externalQuestions). 문항 id는 서로 겹치지 않는다.
  const questions = [
    ...(Array.isArray(program.formQuestions) ? (program.formQuestions as ExternalQuestion[]) : []),
    ...(Array.isArray(program.externalQuestions) ? (program.externalQuestions as ExternalQuestion[]) : []),
  ];
  const answers = parseExternalAnswers(d.answers, questions);
  const fileTypes = Array.isArray(program.applicationFileTypes) ? (program.applicationFileTypes as string[]) : [];
  const file = d.applicationFileData ? parseExternalFile(d.applicationFileName, d.applicationFileData, fileTypes) : null;
  if (program.requireApplicationFile === true && !file) {
    throw new HttpsError("invalid-argument", "신청서 파일을 첨부해주세요.");
  }

  const lookupKey = externalLookupKey(name, phone);
  const appId = `${programId}_${sessionId}_ext_${lookupKey.slice(0, 32)}`;
  const appRef = db.collection("externalProgramApplications").doc(appId);
  const secretRef = db.collection("externalApplicantSecrets").doc(appId);
  const counterRef = programRef.collection("counters").doc(sessionId);
  const salt = crypto.randomBytes(16).toString("hex");
  const pinHash = hashPin(pin, salt);
  const runEnd = tsMillis(session.runEnd) ?? Date.now();

  // 이미 신청한 사람이면 파일을 올리기 전에 돌려보낸다(같은 신청 경로의 기존 파일을 건드리지 않게).
  if ((await appRef.get()).exists) {
    throw new HttpsError("already-exists", "이미 이 회차에 신청하셨습니다. 신청 조회에서 확인해주세요.");
  }

  // 파일은 신청서 저장 전에 올리고, 신청이 실패하면 지운다. 브라우저가 보낸 형식이 아니라 확인한 형식으로 저장하고,
  // 내려받을 때 브라우저가 실행하지 않고 저장하도록 attachment로 둔다.
  let filePath = "";
  if (file) {
    filePath = `${externalFilePrefix(appId)}${crypto.randomBytes(8).toString("hex")}${file.ext}`;
    await admin
      .storage()
      .bucket()
      .file(filePath)
      .save(file.bytes, {
        resumable: false,
        contentType: file.mime,
        metadata: {
          contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          metadata: { firebaseStorageDownloadTokens: crypto.randomUUID() },
        },
      });
  }

  try {
  await db.runTransaction(async (tx) => {
    const [freshProgram, counter, existing] = await Promise.all([tx.get(programRef), tx.get(counterRef), tx.get(appRef)]);
    const s = freshProgram.data()?.sessions?.[sessionId] as Record<string, unknown> | undefined;
    const now = Date.now();
    if (!s || freshProgram.data()?.allowExternal !== true || freshProgram.data()?.isPublished !== true) {
      throw new HttpsError("failed-precondition", "외부인 신청을 받지 않는 프로그램입니다.");
    }
    const start = tsMillis(s.applyStart);
    const end = tsMillis(s.applyEnd);
    if (start === null || end === null || now < start || now > end) {
      throw new HttpsError("failed-precondition", "신청기간이 아닙니다.");
    }
    if (existing.exists) throw new HttpsError("already-exists", "이미 이 회차에 신청하셨습니다. 신청 조회에서 확인해주세요.");
    const count = Number(counter.data()?.count ?? 0);
    const capacity = typeof s.capacity === "number" ? s.capacity : null;
    if (capacity !== null && count + Number(s.externalCount ?? 0) >= capacity) {
      throw new HttpsError("resource-exhausted", "정원이 마감되었습니다.");
    }
    if (counter.exists) tx.update(counterRef, { count: count + 1 });
    else tx.set(counterRef, { count: 1 });
    tx.set(appRef, {
      programId,
      programTitle: String(freshProgram.data()?.title ?? ""),
      sessionId,
      sessionRound: Number(s.round ?? 1),
      name,
      // 연락처·이메일·팀원·추가 질문 응답은 암호문으로만 저장하고 화면용 마스킹 값만 평문으로 둔다.
      phoneMasked: maskExternalPhone(phone),
      emailMasked: maskEmail(email),
      privateEnc: encryptPrivate({ phone, email, teamMembers, answers }, EXTERNAL_PII_ENC_KEY.value(), appId),
      route,
      teamName,
      applicationFilePath: filePath,
      applicationFileName: file?.name ?? "",
      privacyAgreed: true,
      status: "신청",
      lookupKey,
      appliedAt: admin.firestore.FieldValue.serverTimestamp(),
      retainUntil: admin.firestore.Timestamp.fromMillis(runEnd + EXTERNAL_RETENTION_MS),
    });
    tx.set(secretRef, { lookupKey, pinHash, salt, createdAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  } catch (err) {
    if (filePath) await admin.storage().bucket().file(filePath).delete().catch(() => undefined);
    throw err;
  }

  return { success: true };
});

/** 이름+번호+비밀번호로 본인 신청을 찾는다. 비밀번호가 맞는 신청만 돌려주고, 하나도 맞지 않으면
 *  실패 횟수를 올린다(5회면 1시간 잠금). 내역이 없을 때와 틀렸을 때 응답은 같다(빈 목록). */
async function findExternalApplications(
  request: CallableRequest,
  scope: string
): Promise<{ lookupKey: string; docs: FirebaseFirestore.QueryDocumentSnapshot[] }> {
  const d = (request.data ?? {}) as Record<string, unknown>;
  const name = parseExternalName(d.name);
  const phone = parseExternalPhone(d.phone);
  const pin = parseExternalPin(d.pin);
  await enforceRateLimit(request, scope, 30, 10 * 60);

  const db = admin.firestore();
  const lookupKey = externalLookupKey(name, phone);
  const guardRef = db.collection("externalLookupGuards").doc(lookupKey);
  const now = Date.now();
  // 비밀번호를 대조하기 전에 이번 시도를 "실패"로 먼저 기록하고(맞으면 아래에서 지운다), 잠금 여부도 같은
  // 트랜잭션에서 판단한다. 예전에는 잠금 확인과 실패 기록이 따로 일어나서, 동시에 수천 건을 보내면 모두
  // 잠기기 전 상태로 읽혀 4자리(1만 가지)를 한꺼번에 대입할 수 있었다.
  const locked = await db.runTransaction(async (tx) => {
    const g = (await tx.get(guardRef)).data();
    if (g?.lockedUntil && (g.lockedUntil as FirebaseFirestore.Timestamp).toMillis() > now) return true;
    const windowStart = (g?.windowStart as number | undefined) ?? 0;
    const inWindow = now - windowStart < EXTERNAL_LOOKUP_LOCK_MS;
    const failures = (inWindow ? ((g?.failures as number | undefined) ?? 0) : 0) + 1;
    tx.set(guardRef, {
      windowStart: inWindow ? windowStart : now,
      failures,
      lockedUntil:
        failures >= EXTERNAL_LOOKUP_MAX_FAILURES ? admin.firestore.Timestamp.fromMillis(now + EXTERNAL_LOOKUP_LOCK_MS) : null,
      expiresAt: admin.firestore.Timestamp.fromMillis(now + 2 * EXTERNAL_LOOKUP_LOCK_MS),
    });
    return false;
  });
  if (locked) {
    await recordSecurityEvent("lookup_locked", scope, { request });
    throw new HttpsError("resource-exhausted", "조회 비밀번호를 여러 번 틀려 1시간 동안 조회가 제한됩니다.");
  }

  const snap = await db.collection("externalProgramApplications").where("lookupKey", "==", lookupKey).get();
  if (snap.empty) {
    // 내역이 있을 때와 응답 시간이 비슷하도록 같은 비용의 해시를 한 번 돌린다.
    burnPinCheck(pin);
    return { lookupKey, docs: [] };
  }

  const secrets = await db.getAll(...snap.docs.map((doc) => db.collection("externalApplicantSecrets").doc(doc.id)));
  const matched = snap.docs.filter((doc, i) => {
    const s = secrets[i].data();
    if (!s?.pinHash || !s.salt || s.lookupKey !== lookupKey) return false;
    return pinMatches(pin, s.salt as string, s.pinHash as string);
  });

  // 맞으면 미리 적어 둔 실패 기록을 지운다.
  if (matched.length > 0) await guardRef.delete();
  return { lookupKey, docs: matched };
}

export const lookupExternalApplications = onCall({ secrets: [EXTERNAL_PII_ENC_KEY, RECAPTCHA_SECRET_KEY] }, async (request) => {
  const { docs } = await findExternalApplications(request, "lookupExternalApplications");
  const db = admin.firestore();
  const programIds = [...new Set(docs.map((doc) => doc.data().programId as string))];
  const programs = programIds.length > 0 ? await db.getAll(...programIds.map((id) => db.collection("programs").doc(id))) : [];
  const programById = new Map(programs.map((p) => [p.id, p.data()]));
  const now = Date.now();

  const items = docs
    .map((doc) => {
      const a = doc.data();
      const s = programById.get(a.programId)?.sessions?.[a.sessionId] as Record<string, unknown> | undefined;
      const applyStart = tsMillis(s?.applyStart);
      const applyEnd = tsMillis(s?.applyEnd);
      return {
        id: doc.id,
        programId: a.programId as string,
        programTitle: a.programTitle as string,
        sessionRound: Number(a.sessionRound ?? 0),
        runStart: tsMillis(s?.runStart),
        runEnd: tsMillis(s?.runEnd),
        status: a.status as string,
        note: a.status === "반려" ? String(a.note ?? "") : "",
        appliedAt: tsMillis(a.appliedAt) ?? 0,
        cancellable:
          a.status === "신청" && applyStart !== null && applyEnd !== null && now >= applyStart && now <= applyEnd,
      };
    })
    .sort((x, y) => y.appliedAt - x.appliedAt);
  return { items };
});

/** 외부인 본인 신청 취소 — "신청" 상태이고 신청기간 안일 때만(재학생과 같은 기준). */
export const cancelExternalApplication = onCall({ secrets: [EXTERNAL_PII_ENC_KEY, RECAPTCHA_SECRET_KEY] }, async (request) => {
  const applicationId = (request.data as { applicationId?: unknown })?.applicationId;
  if (typeof applicationId !== "string" || !FIRESTORE_ID_PATTERN.test(applicationId)) {
    throw new HttpsError("invalid-argument", "신청 정보가 올바르지 않습니다.");
  }
  const { docs } = await findExternalApplications(request, "cancelExternalApplication");
  if (!docs.some((doc) => doc.id === applicationId)) {
    throw new HttpsError("not-found", "신청 내역을 찾을 수 없습니다.");
  }

  const db = admin.firestore();
  const appRef = db.collection("externalProgramApplications").doc(applicationId);
  await db.runTransaction(async (tx) => {
    const app = await tx.get(appRef);
    const a = app.data();
    if (!a) throw new HttpsError("not-found", "신청 내역을 찾을 수 없습니다.");
    const programRef = db.collection("programs").doc(a.programId as string);
    const counterRef = programRef.collection("counters").doc(a.sessionId as string);
    const [program, counter] = await Promise.all([tx.get(programRef), tx.get(counterRef)]);
    const s = program.data()?.sessions?.[a.sessionId as string] as Record<string, unknown> | undefined;
    const now = Date.now();
    const start = tsMillis(s?.applyStart);
    const end = tsMillis(s?.applyEnd);
    if (a.status !== "신청" || start === null || end === null || now < start || now > end) {
      throw new HttpsError("failed-precondition", "신청기간이 지났거나 이미 처리된 신청이라 취소할 수 없습니다.");
    }
    if (counter.exists) tx.update(counterRef, { count: Math.max(0, Number(counter.data()?.count ?? 0) - 1) });
    tx.delete(appRef);
    tx.delete(db.collection("externalApplicantSecrets").doc(applicationId));
  });
  await deleteExternalFiles(applicationId);
  return { success: true };
});

/** 관리자가 외부인 신청자의 연락처·이메일·팀원·추가 질문 응답을 볼 때, 그 순간에만 서버에서 복호화해
 *  돌려준다. 관리자 권한을 확인하고, 호출할 때마다 누가·언제·어떤 신청을·어떤 용도로 열람했는지
 *  externalApplicantAccessLogs에 남긴다(관리자만 조회, 클라이언트 쓰기 불가). */
export const revealExternalApplicants = onCall({ secrets: [EXTERNAL_PII_ENC_KEY] }, async (request) => {
  await requireAdminAuth(request.auth);
  const { ids, purpose } = (request.data ?? {}) as { ids?: unknown; purpose?: unknown };
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_REVEAL_BATCH) {
    throw new HttpsError("invalid-argument", `한 번에 1~${MAX_REVEAL_BATCH}건까지 열람할 수 있습니다.`);
  }
  if (!ids.every((id) => typeof id === "string" && FIRESTORE_ID_PATTERN.test(id))) {
    throw new HttpsError("invalid-argument", "신청 정보 형식이 올바르지 않습니다.");
  }
  if (purpose !== "view" && purpose !== "export" && purpose !== "signature") {
    throw new HttpsError("invalid-argument", "열람 용도가 올바르지 않습니다.");
  }
  const uniqueIds = [...new Set(ids as string[])];

  const db = admin.firestore();
  const snaps = await db.getAll(...uniqueIds.map((id) => db.collection("externalProgramApplications").doc(id)));
  const key = EXTERNAL_PII_ENC_KEY.value();
  const items: Record<string, ReturnType<typeof decryptPrivate>> = {};
  let failed = 0;
  for (const snap of snaps) {
    const enc = snap.data()?.privateEnc;
    if (typeof enc !== "string") continue;
    try {
      items[snap.id] = decryptPrivate(enc, key, snap.id);
    } catch (err) {
      failed++;
      console.error("external PII decrypt failed", snap.id, err);
    }
  }

  // 열람 기록에는 신청 문서 ID와 프로그램만 남기고 개인정보 원문은 남기지 않는다.
  await db.collection("externalApplicantAccessLogs").add({
    adminUid: request.auth!.uid,
    adminEmail: request.auth?.token.email ?? null,
    purpose,
    applicationIds: uniqueIds,
    programIds: [...new Set(snaps.map((s) => s.data()?.programId).filter((v): v is string => typeof v === "string"))],
    revealedCount: Object.keys(items).length,
    failedCount: failed,
    accessedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { items };
});

/** 관리자가 외부인 신청서의 오탈자 등을 고친다. 연락처·이메일·팀원·응답은 다시 암호화해 저장하고,
 *  이름이나 번호를 고치면 신청자가 고친 값으로 조회·취소할 수 있게 조회키도 함께 바꾼다(조회 비밀번호는 그대로).
 *  무엇을 고쳤는지(항목 이름만, 원문 제외)를 열람 기록에 purpose "edit"로 남긴다. */
export const updateExternalApplicant = onCall({ secrets: [EXTERNAL_PII_ENC_KEY] }, async (request) => {
  await requireAdminAuth(request.auth);
  const d = (request.data ?? {}) as Record<string, unknown>;
  if (typeof d.id !== "string" || !FIRESTORE_ID_PATTERN.test(d.id)) {
    throw new HttpsError("invalid-argument", "신청 정보가 올바르지 않습니다.");
  }
  const appId = d.id;
  const name = parseExternalName(d.name);
  const phone = parseExternalPhone(d.phone);
  const email = parseExternalEmail(d.email);

  const db = admin.firestore();
  const appRef = db.collection("externalProgramApplications").doc(appId);
  const secretRef = db.collection("externalApplicantSecrets").doc(appId);
  const key = EXTERNAL_PII_ENC_KEY.value();
  const lookupKey = externalLookupKey(name, phone);

  const changed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(appRef);
    const a = snap.data();
    if (!a) throw new HttpsError("not-found", "신청 내역을 찾을 수 없습니다.");
    const program = (await tx.get(db.collection("programs").doc(a.programId as string))).data() ?? {};
    const prev =
      typeof a.privateEnc === "string"
        ? decryptPrivate(a.privateEnc, key, appId)
        : { phone: "", email: "", teamMembers: "", answers: {} };

    // 신청 뒤에 경로 보기가 바뀌었을 수 있어 고치지 않은 경로는 그대로 받는다.
    const routeOptions = Array.isArray(program.externalRouteOptions) ? (program.externalRouteOptions as string[]) : [];
    const route = d.route === a.route ? String(a.route ?? "") : parseExternalRoute(d.route, routeOptions);
    const isTeam = program.teamType === "팀" || !!a.teamName;
    const teamName = isTeam ? cleanText(d.teamName, "팀명", 50) : "";
    const teamMembers = isTeam ? cleanText(d.teamMembers, "팀원", 1000, { multiline: true }) : "";
    const questions = [
      ...(Array.isArray(program.formQuestions) ? (program.formQuestions as ExternalQuestion[]) : []),
      ...(Array.isArray(program.externalQuestions) ? (program.externalQuestions as ExternalQuestion[]) : []),
    ];
    const answers = parseAdminEditedAnswers(d.answers, questions, prev.answers);

    const fields: string[] = [];
    if (name !== a.name) fields.push("name");
    if (phone !== prev.phone) fields.push("phone");
    if (email !== prev.email) fields.push("email");
    if (route !== a.route) fields.push("route");
    if (teamName !== (a.teamName ?? "")) fields.push("teamName");
    if (teamMembers !== prev.teamMembers) fields.push("teamMembers");
    if (JSON.stringify(answers) !== JSON.stringify(prev.answers)) fields.push("answers");
    if (fields.length === 0) return fields;

    if (lookupKey !== a.lookupKey) {
      // 고친 이름·번호로 같은 회차에 이미 신청한 사람이 있으면 조회가 섞이므로 막는다.
      const dup = await tx.get(
        db
          .collection("externalProgramApplications")
          .where("lookupKey", "==", lookupKey)
          .where("programId", "==", a.programId)
          .where("sessionId", "==", a.sessionId)
          .limit(1)
      );
      if (!dup.empty) {
        throw new HttpsError("already-exists", "같은 이름·번호로 이 회차에 신청한 내역이 이미 있습니다.");
      }
      const secret = await tx.get(secretRef);
      if (secret.exists) tx.update(secretRef, { lookupKey });
    }

    tx.update(appRef, {
      name,
      route,
      teamName,
      lookupKey,
      phoneMasked: maskExternalPhone(phone),
      emailMasked: maskEmail(email),
      privateEnc: encryptPrivate({ phone, email, teamMembers, answers }, key, appId),
      editedAt: admin.firestore.FieldValue.serverTimestamp(),
      editedBy: request.auth?.token.email ?? request.auth!.uid,
    });
    return fields;
  });

  if (changed.length > 0) {
    const programId = (await appRef.get()).data()?.programId ?? null;
    await db.collection("externalApplicantAccessLogs").add({
      adminUid: request.auth!.uid,
      adminEmail: request.auth?.token.email ?? null,
      purpose: "edit",
      applicationIds: [appId],
      programIds: programId ? [programId] : [],
      changedFields: changed,
      accessedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }
  return { success: true, changed };
});

// ---------------------------------------------------------------------------
// 재학생 프로그램 신청 —예전에는 학생 브라우저가 programApplications에 연락처·이메일·팀원·설문 응답을
// 평문으로 직접 썼다. 이제 이 함수만 신청서를 만들고(규칙 create: false), 그 항목들은 재학생 연락처 키
// (PHONE_ENC_KEY)로 외부인 신청과 같은 방식(AES-256-GCM, 문서 ID를 AAD로)으로 privateEnc에 묶어 저장한다.
// 문서에는 화면용 마스킹 값만 평문으로 남고, 관리자는 revealProgramApplicants로 볼 때마다 기록이 남는다.
// ---------------------------------------------------------------------------

const STORAGE_BUCKET = "aura-d2e32.firebasestorage.app";

export const submitProgramApplication = onCall({ secrets: [PHONE_ENC_KEY] }, async (request) => {
  const studentId = await requireActiveStudent(request.auth);
  const d = (request.data ?? {}) as Record<string, unknown>;
  if (typeof d.programId !== "string" || !FIRESTORE_ID_PATTERN.test(d.programId)) {
    throw new HttpsError("invalid-argument", "프로그램 정보가 올바르지 않습니다.");
  }
  if (typeof d.sessionId !== "string" || !FIRESTORE_ID_PATTERN.test(d.sessionId)) {
    throw new HttpsError("invalid-argument", "회차 정보가 올바르지 않습니다.");
  }
  if (d.privacyAgreed !== true) throw new HttpsError("invalid-argument", "개인정보 제공에 동의해주세요.");
  const phone = typeof d.phone === "string" ? d.phone.replace(/[^0-9]/g, "") : "";
  if (typeof d.phone !== "string" || d.phone.length > 20 || !/^0\d{8,10}$/.test(phone)) {
    throw new HttpsError("invalid-argument", "연락처를 숫자로 정확히 입력해주세요.");
  }
  const email = parseExternalEmail(d.email);

  const db = admin.firestore();
  const programId = d.programId;
  const sessionId = d.sessionId;
  const programRef = db.collection("programs").doc(programId);
  const [programSnap, studentSnap] = await Promise.all([programRef.get(), db.collection("students").doc(studentId).get()]);
  const program = programSnap.data();
  const student = studentSnap.data();
  if (!program || program.isPublished !== true || !program.sessions?.[sessionId]) {
    throw new HttpsError("failed-precondition", "신청할 수 없는 프로그램입니다.");
  }
  if (!student) throw new HttpsError("failed-precondition", "학생 정보를 찾을 수 없습니다.");

  const isTeam = program.teamType === "팀";
  const teamName = isTeam ? cleanText(d.teamName, "팀명", 50, { required: true }) : "";
  const teamMembers = isTeam ? cleanText(d.teamMembers, "팀원", 1000, { required: true, multiline: true }) : "";
  const questions = Array.isArray(program.formQuestions) ? (program.formQuestions as ExternalQuestion[]) : [];
  const answers = parseExternalAnswers(d.answers, questions);
  const fileUrl = cleanText(d.applicationFileUrl, "신청서", 2000);
  const fileName = fileUrl ? cleanText(d.applicationFileName, "신청서 파일명", 200) : "";
  if (fileUrl && !isOwnApplicationFileUrl(fileUrl, studentId, STORAGE_BUCKET)) {
    throw new HttpsError("invalid-argument", "신청서 파일이 올바르지 않습니다. 다시 첨부해주세요.");
  }
  if (program.requireApplicationFile === true && !fileUrl) {
    throw new HttpsError("invalid-argument", "신청서 파일을 첨부해주세요.");
  }

  const appId = `${programId}_${sessionId}_${studentId}`;
  const appRef = db.collection("programApplications").doc(appId);
  const counterRef = programRef.collection("counters").doc(sessionId);

  await db.runTransaction(async (tx) => {
    const [fresh, counter, existing] = await Promise.all([tx.get(programRef), tx.get(counterRef), tx.get(appRef)]);
    const p = fresh.data();
    const s = p?.sessions?.[sessionId] as Record<string, unknown> | undefined;
    const now = Date.now();
    if (!p || p.isPublished !== true || !s) throw new HttpsError("failed-precondition", "신청할 수 없는 프로그램입니다.");
    const start = tsMillis(s.applyStart);
    const end = tsMillis(s.applyEnd);
    if (start === null || end === null || now < start || now > end) {
      throw new HttpsError("failed-precondition", "신청기간이 아닙니다.");
    }
    if (existing.exists) throw new HttpsError("already-exists", "이미 이 회차에 신청했어요. 신청내역에서 확인해주세요.");
    const count = Number(counter.data()?.count ?? 0);
    const capacity = typeof s.capacity === "number" ? s.capacity : null;
    if (capacity !== null && count + Number(s.externalCount ?? 0) >= capacity) {
      throw new HttpsError("resource-exhausted", "정원이 마감되어 신청할 수 없어요.");
    }
    if (counter.exists) tx.update(counterRef, { count: count + 1 });
    else tx.set(counterRef, { count: 1 });
    tx.set(appRef, {
      programId,
      programTitle: String(p.title ?? ""),
      teamType: p.teamType === "팀" ? "팀" : "개인",
      sessionId,
      sessionRound: Number(s.round ?? 1),
      studentId,
      // 이름·학과는 요청 값이 아니라 학생명단에서 가져온다.
      studentName: String(student.name ?? ""),
      department: String(student.department ?? ""),
      phoneMasked: maskExternalPhone(phone),
      emailMasked: maskEmail(email),
      privateEnc: encryptPrivate({ phone, email, teamMembers, answers }, PHONE_ENC_KEY.value(), appId),
      teamName,
      applicationFileUrl: fileUrl,
      applicationFileName: fileName,
      privacyAgreed: true,
      status: "신청",
      appliedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { success: true, phoneMasked: maskExternalPhone(phone), emailMasked: maskEmail(email) };
});

/** 예전 방식(평문)으로 저장된 신청서의 개인정보 — 아직 privateEnc로 옮기기 전 문서용. */
function legacyProgramPrivate(data: FirebaseFirestore.DocumentData): ReturnType<typeof decryptPrivate> {
  return {
    phone: String(data.phone ?? ""),
    email: String(data.email ?? ""),
    teamMembers: String(data.teamMembers ?? ""),
    answers: (data.answers as Record<string, string | string[]> | undefined) ?? {},
  };
}

/** 관리자가 재학생 신청자의 연락처·이메일·팀원·설문 응답을 볼 때 그 순간에만 풀어서 돌려준다.
 *  누가·언제·어떤 신청을·어떤 용도로 열람했는지 programApplicantAccessLogs에 남긴다. */
export const revealProgramApplicants = onCall({ secrets: [PHONE_ENC_KEY] }, async (request) => {
  await requireAdminAuth(request.auth);
  const { ids, purpose } = (request.data ?? {}) as { ids?: unknown; purpose?: unknown };
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_REVEAL_BATCH) {
    throw new HttpsError("invalid-argument", `한 번에 1~${MAX_REVEAL_BATCH}건까지 열람할 수 있습니다.`);
  }
  if (!ids.every(isDocId)) throw new HttpsError("invalid-argument", "신청 정보 형식이 올바르지 않습니다.");
  if (purpose !== "view" && purpose !== "export") throw new HttpsError("invalid-argument", "열람 용도가 올바르지 않습니다.");
  const uniqueIds = [...new Set(ids as string[])];

  const db = admin.firestore();
  const snaps = await db.getAll(...uniqueIds.map((id) => db.collection("programApplications").doc(id)));
  const key = PHONE_ENC_KEY.value();
  const items: Record<string, ReturnType<typeof decryptPrivate>> = {};
  let failed = 0;
  for (const snap of snaps) {
    const data = snap.data();
    if (!data) continue;
    if (typeof data.privateEnc !== "string") {
      items[snap.id] = legacyProgramPrivate(data);
      continue;
    }
    try {
      items[snap.id] = decryptPrivate(data.privateEnc, key, snap.id);
    } catch (err) {
      failed++;
      console.error("program applicant decrypt failed", snap.id, err);
    }
  }

  await db.collection("programApplicantAccessLogs").add({
    adminUid: request.auth!.uid,
    adminEmail: request.auth?.token.email ?? null,
    purpose,
    applicationIds: uniqueIds,
    programIds: [...new Set(snaps.map((s) => s.data()?.programId).filter((v): v is string => typeof v === "string"))],
    revealedCount: Object.keys(items).length,
    failedCount: failed,
    accessedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  return { items };
});

/** 관리자가 재학생 신청서의 오탈자 등을 고친다. 이름·학과는 신청 당시 학생명단에서 복사한 값이라 여기서
 *  고쳐도 학생명단은 바뀌지 않는다. 연락처·이메일·팀원·응답은 다시 암호화해 저장하고(예전 평문 문서면
 *  이참에 평문 필드를 지운다), 고친 항목 이름만 열람 기록에 purpose "edit"로 남긴다. */
export const updateProgramApplicant = onCall({ secrets: [PHONE_ENC_KEY] }, async (request) => {
  await requireAdminAuth(request.auth);
  const d = (request.data ?? {}) as Record<string, unknown>;
  if (!isDocId(d.id)) throw new HttpsError("invalid-argument", "신청 정보가 올바르지 않습니다.");
  const appId = d.id;
  const studentName = parseExternalName(d.studentName);
  const department = cleanText(d.department, "학과", 50);
  if (/^[=+\-@]/.test(department)) throw new HttpsError("invalid-argument", "학과를 올바르게 입력해주세요.");
  const phone = typeof d.phone === "string" ? d.phone.replace(/[^0-9]/g, "") : "";
  if (typeof d.phone !== "string" || d.phone.length > 20 || !/^0\d{8,10}$/.test(phone)) {
    throw new HttpsError("invalid-argument", "연락처를 숫자로 정확히 입력해주세요.");
  }
  const email = parseExternalEmail(d.email);

  const db = admin.firestore();
  const appRef = db.collection("programApplications").doc(appId);
  const key = PHONE_ENC_KEY.value();

  const changed = await db.runTransaction(async (tx) => {
    const a = (await tx.get(appRef)).data();
    if (!a) throw new HttpsError("not-found", "신청 내역을 찾을 수 없습니다.");
    const program = (await tx.get(db.collection("programs").doc(a.programId as string))).data() ?? {};
    const legacy = typeof a.privateEnc !== "string";
    const prev = legacy ? legacyProgramPrivate(a) : decryptPrivate(a.privateEnc, key, appId);

    const isTeam = program.teamType === "팀" || a.teamType === "팀" || !!a.teamName;
    const teamName = isTeam ? cleanText(d.teamName, "팀명", 50) : "";
    const teamMembers = isTeam ? cleanText(d.teamMembers, "팀원", 1000, { multiline: true }) : "";
    const questions = Array.isArray(program.formQuestions) ? (program.formQuestions as ExternalQuestion[]) : [];
    const answers = parseAdminEditedAnswers(d.answers, questions, prev.answers);

    const fields: string[] = [];
    if (studentName !== a.studentName) fields.push("studentName");
    if (department !== a.department) fields.push("department");
    if (phone !== prev.phone.replace(/[^0-9]/g, "")) fields.push("phone");
    if (email !== prev.email) fields.push("email");
    if (teamName !== (a.teamName ?? "")) fields.push("teamName");
    if (teamMembers !== prev.teamMembers) fields.push("teamMembers");
    if (JSON.stringify(answers) !== JSON.stringify(prev.answers)) fields.push("answers");
    if (fields.length === 0) return fields;

    tx.update(appRef, {
      studentName,
      department,
      teamName,
      phoneMasked: maskExternalPhone(phone),
      emailMasked: maskEmail(email),
      privateEnc: encryptPrivate({ phone, email, teamMembers, answers }, key, appId),
      editedAt: admin.firestore.FieldValue.serverTimestamp(),
      editedBy: request.auth?.token.email ?? request.auth!.uid,
      ...(legacy
        ? {
            phone: admin.firestore.FieldValue.delete(),
            email: admin.firestore.FieldValue.delete(),
            teamMembers: admin.firestore.FieldValue.delete(),
            answers: admin.firestore.FieldValue.delete(),
          }
        : {}),
    });
    return fields;
  });

  if (changed.length > 0) {
    const programId = (await appRef.get()).data()?.programId ?? null;
    await db.collection("programApplicantAccessLogs").add({
      adminUid: request.auth!.uid,
      adminEmail: request.auth?.token.email ?? null,
      purpose: "edit",
      applicationIds: [appId],
      programIds: programId ? [programId] : [],
      changedFields: changed,
      accessedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }
  return { success: true, changed };
});

/** 예전 방식으로 평문 저장된 재학생 신청서를 privateEnc로 옮기고 평문 필드를 지운다. 매일 돌지만 옮길
 *  문서가 없으면 바로 끝난다 — 배포 직후에는 Cloud Scheduler에서 한 번 직접 실행한다. */
export const secureLegacyProgramApplications = onSchedule(
  { schedule: "every day 04:30", timeZone: "Asia/Seoul", secrets: [PHONE_ENC_KEY] },
  async () => {
    const db = admin.firestore();
    const key = PHONE_ENC_KEY.value();
    const snap = await db.collection("programApplications").get();
    const legacy = snap.docs.filter((doc) => typeof doc.data().privateEnc !== "string");
    for (let i = 0; i < legacy.length; i += 400) {
      const batch = db.batch();
      for (const doc of legacy.slice(i, i + 400)) {
        const data = doc.data();
        const info = legacyProgramPrivate(data);
        const digits = info.phone.replace(/[^0-9]/g, "");
        batch.update(doc.ref, {
          privateEnc: encryptPrivate(info, key, doc.id),
          phoneMasked: digits.length >= 8 ? maskExternalPhone(digits) : "",
          emailMasked: info.email.includes("@") ? maskEmail(info.email) : "",
          phone: admin.firestore.FieldValue.delete(),
          email: admin.firestore.FieldValue.delete(),
          teamMembers: admin.firestore.FieldValue.delete(),
          answers: admin.firestore.FieldValue.delete(),
        });
      }
      await batch.commit();
    }
    console.log(`secured ${legacy.length} legacy program applications`);
  }
);

/** 보유기간(회차 진행 종료 + 1년)이 지난 외부인 신청과 조회 비밀번호 해시를 매일 파기한다. */
export const purgeExpiredExternalApplications = onSchedule(
  { schedule: "every day 04:00", timeZone: "Asia/Seoul" },
  async () => {
    const db = admin.firestore();
    const now = admin.firestore.Timestamp.now();
    for (;;) {
      const snap = await db.collection("externalProgramApplications").where("retainUntil", "<", now).limit(200).get();
      if (snap.empty) break;
      const batch = db.batch();
      snap.docs.forEach((doc) => {
        batch.delete(doc.ref);
        batch.delete(db.collection("externalApplicantSecrets").doc(doc.id));
      });
      await batch.commit();
      // 신청서 파일도 함께 파기한다.
      await Promise.all(snap.docs.map((doc) => deleteExternalFiles(doc.id)));
      if (snap.size < 200) break;
    }
    // 끝난 잠금 기록도 정리한다.
    const guards = await db.collection("externalLookupGuards").where("expiresAt", "<", now).limit(400).get();
    if (!guards.empty) {
      const batch = db.batch();
      guards.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
  }
);

/** 관리자 로그인 위치 검사(Identity Platform 차단 함수). IP는 Google 인증 서버가 확인한 실제 접속 주소라 요청
 *  헤더로 위조할 수 없다. 허용 목록은 securityConfig/adminAccess.allowedIps(클라이언트 접근 불가).
 *
 *  securityConfig/adminAccess.ipMode:
 *   - "alert"(기본): 허용 IP 밖 로그인도 통과시키되 기록하고 본인과 최고 관리자에게 알림 메일을 보낸다.
 *     관리자 화면 자체는 Cloudflare가 "허용 IP 또는 등록된 기기 인증서(mTLS)"로만 열어 주고, 로그인에는 비밀번호 +
 *     OTP가 필요하다. Firebase 로그인 요청은 Cloudflare를 거치지 않아 여기서는 기기 인증서를 볼 수 없으므로
 *     막는 대신 알린다.
 *   - "block": 허용 IP 밖 관리자 로그인을 막는다(목록이 비면 모두 막힘).
 *
 *  주의: 이 함수는 학생 로그인에도 매번 불린다. 여기서 오류가 나면 모든 로그인이 실패하므로, 학생 계정은
 *  관리자 여부만 빠르게 확인하고 그대로 통과시키며, 알림 메일 실패도 로그인을 막지 않는다. */
export const beforeAdminSignIn = beforeUserSignedIn({ region: "asia-northeast3", secrets: [RESEND_API_KEY] }, async (event) => {
  const user = event.data;
  if (!user) return;
  const db = admin.firestore();
  const isAdminAccount =
    looksLikeAdminAccount(user.email, user.customClaims) || (await db.collection("admins").doc(user.uid).get()).exists;
  if (!isAdminAccount) {
    // 비밀번호를 연속으로 틀려 잠긴 학생은 어떤 경로(로그인 화면·직접 API 호출)로도 로그인할 수 없다.
    // 읽기 오류로 모든 학생 로그인이 막히면 안 되므로 확인 실패는 통과시킨다.
    const locked = await loginGuardRef(user.uid)
      .get()
      .then((g) => !!g.data()?.lockedAt)
      .catch(() => false);
    if (locked) {
      throw new HttpsError("permission-denied", LOGIN_LOCKED_MESSAGE);
    }
    return;
  }

  const config = await db.collection("securityConfig").doc("adminAccess").get();
  const allowed = isIpAllowed(event.ipAddress, config.data()?.allowedIps);
  await db.collection("adminSignInLogs").add({
    uid: user.uid,
    email: user.email ?? null,
    ip: event.ipAddress ?? null,
    userAgent: event.userAgent ?? null,
    allowed,
    at: admin.firestore.FieldValue.serverTimestamp(),
  });
  if (allowed) return;
  if (config.data()?.ipMode === "block") {
    throw new HttpsError("permission-denied", "허용되지 않은 위치에서의 관리자 로그인입니다.");
  }
  await sendOffsiteSignInAlert(user.email ?? null, event.ipAddress ?? null, event.userAgent ?? null).catch((e) =>
    console.error("offsite sign-in alert failed", e)
  );
});

/** 허용 IP 밖 관리자 로그인 알림: 로그인한 본인과 최고 관리자에게 보낸다. */
async function sendOffsiteSignInAlert(email: string | null, ip: string | null, userAgent: string | null) {
  const supers = await admin.firestore().collection("admins").where("role", "==", "super").get();
  const to = [...new Set([email, ...supers.docs.map((d) => d.data().email as string | undefined)])].filter(
    (x): x is string => typeof x === "string" && x.includes("@")
  );
  if (!to.length) return;
  const when = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
  await new Resend(RESEND_API_KEY.value()).emails.send({
    from: "A.U.R.A 마일리지 <aura@axlab.scnuai.com>",
    to,
    subject: "[A.U.R.A 관리자] 허용 IP 밖에서 관리자 로그인",
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
        <h1 style="font-size:18px;">허용 IP 밖에서 관리자 로그인이 있었습니다</h1>
        <ul style="color:#333; line-height:1.7; padding-left:20px;">
          <li>계정: ${escapeHtml(email ?? "(알 수 없음)")}</li>
          <li>시각: ${escapeHtml(when)}</li>
          <li>IP: ${escapeHtml(ip ?? "(알 수 없음)")}</li>
          <li>기기: ${escapeHtml((userAgent ?? "(알 수 없음)").slice(0, 200))}</li>
        </ul>
        <p style="color:#333;">본인이 등록된 기기로 로그인한 것이면 무시하셔도 됩니다. 본인이 아니라면 즉시 비밀번호를 바꾸고
        최고 관리자 화면에서 해당 계정을 비활성화하세요.</p>
      </div>
    `,
  });
}

// ───────────────────────── 관리자 계정·허용 IP 관리 (최고 관리자 전용) ─────────────────────────

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);
}

async function logAdminAccountAction(by: string, action: string, target: string, detail?: Record<string, unknown>) {
  await admin.firestore().collection("adminAccountLogs").add({
    by,
    action,
    target,
    detail: detail ?? null,
    at: admin.firestore.FieldValue.serverTimestamp(),
  });
}

/** 비밀번호 설정 링크를 담당자 메일로 보낸다. 링크는 Firebase 기본 재설정 화면으로 연결된다. */
async function sendAdminSetupEmail(email: string, name: string): Promise<void> {
  const link = await admin.auth().generatePasswordResetLink(email);
  await new Resend(RESEND_API_KEY.value()).emails.send({
    from: "A.U.R.A 마일리지 <aura@axlab.scnuai.com>",
    to: email,
    subject: "[A.U.R.A 마일리지] 관리자 계정 비밀번호 설정 안내",
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
        <p style="color:#1a56a8; font-weight:700; font-size:14px;">국립순천대학교 AI인재양성부트캠프사업단</p>
        <h1 style="font-size:20px;">${escapeHtml(name)}님, A.U.R.A 관리자 계정이 발급되었습니다</h1>
        <ol style="color:#333; line-height:1.7; padding-left:20px;">
          <li>아래 버튼을 눌러 비밀번호를 정해주세요. (12자 이상 권장, 링크는 1시간 동안 유효)</li>
          <li><a href="https://aura.scnuai.com/admin/login">aura.scnuai.com/admin/login</a>에서 이메일 주소 전체와 새 비밀번호로 로그인합니다.</li>
          <li>처음 로그인하면 휴대폰 인증 앱(Google/Microsoft Authenticator)을 등록합니다. 이후 로그인 때마다 인증 앱의 6자리 번호가 필요합니다.</li>
        </ol>
        <p style="margin:24px 0;"><a href="${escapeHtml(link)}" style="background:#1a56a8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;">비밀번호 설정하기</a></p>
        <p style="color:#999; font-size:12px;">관리자 로그인은 사업단이 허용한 장소(IP)에서만 가능합니다. 로그인이 막히면 최고 관리자에게 문의해주세요.<br/>본인이 요청하지 않은 메일이라면 무시해주세요.</p>
      </div>
    `,
  });
}

/** 관리자 계정 목록(최고 관리자 전용). */
export const listAdminAccounts = onCall(async (request) => {
  await requireSuperAdmin(request.auth);
  const snap = await admin.firestore().collection("admins").get();
  const users = snap.empty ? [] : (await admin.auth().getUsers(snap.docs.map((d) => ({ uid: d.id })))).users;
  const byUid = new Map(users.map((u) => [u.uid, u]));
  return {
    accounts: snap.docs.map((d) => {
      const data = d.data();
      const u = byUid.get(d.id);
      return {
        uid: d.id,
        email: u?.email ?? data.email ?? null,
        name: (data.name as string | undefined) ?? null,
        role: data.role === "super" ? "super" : "staff",
        disabled: data.disabled === true || u?.disabled === true,
        mfaEnrolled: (u?.multiFactor?.enrolledFactors?.length ?? 0) > 0,
        lastSignInAt: u?.metadata.lastSignInTime ?? null,
        createdAt: u?.metadata.creationTime ?? null,
      };
    }),
  };
});

/** 담당자 관리자 계정 발급: Auth 계정(무작위 비밀번호) + admin 클레임 + admins 문서, 비밀번호 설정 메일 발송. */
export const createAdminAccount = onCall({ secrets: [RESEND_API_KEY] }, async (request) => {
  const by = await requireSuperAdmin(request.auth);
  const { email: rawEmail, name: rawName } = (request.data ?? {}) as { email?: unknown; name?: unknown };
  const email = parseAdminEmail(rawEmail);
  const name = parseAdminName(rawName);
  if (!email) throw new HttpsError("invalid-argument", "이메일 형식이 올바르지 않습니다. (학생 메일 @s.scnu.ac.kr은 쓸 수 없습니다)");
  if (!name) throw new HttpsError("invalid-argument", "이름을 1~30자로 입력해주세요.");
  try {
    await admin.auth().getUserByEmail(email);
    throw new HttpsError("already-exists", "이미 이 이메일로 만든 계정이 있습니다.");
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
  }
  const user = await admin.auth().createUser({
    email,
    // 인증 앱(TOTP) 등록에 필요. 비밀번호 설정 메일을 받아야 로그인할 수 있으므로 메일 소유는 그때 확인된다.
    emailVerified: true,
    password: crypto.randomBytes(32).toString("base64url"),
    displayName: name,
  });
  await admin.auth().setCustomUserClaims(user.uid, { admin: true });
  await admin.firestore().collection("admins").doc(user.uid).set({
    email,
    name,
    role: "staff",
    disabled: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    createdBy: by,
  });
  await logAdminAccountAction(by, "create", user.uid, { email, name });
  try {
    await sendAdminSetupEmail(email, name);
  } catch (e) {
    console.error("admin setup email failed", e);
    return { uid: user.uid, emailSent: false };
  }
  return { uid: user.uid, emailSent: true };
});

/** 화면에서 바꿀 수 있는 담당자 계정인지(최고 관리자 계정은 대상이 아님). */
async function staffTarget(uid: unknown): Promise<{ uid: string; data: FirebaseFirestore.DocumentData }> {
  if (typeof uid !== "string" || !/^[A-Za-z0-9]{1,128}$/.test(uid)) {
    throw new HttpsError("invalid-argument", "대상 계정이 올바르지 않습니다.");
  }
  const snap = await admin.firestore().collection("admins").doc(uid).get();
  if (!snap.exists) throw new HttpsError("not-found", "관리자 계정을 찾을 수 없습니다.");
  if (snap.data()?.role === "super") {
    throw new HttpsError("failed-precondition", "최고 관리자 계정은 화면에서 바꿀 수 없습니다.");
  }
  return { uid, data: snap.data() ?? {} };
}

/** 비밀번호 설정 메일 다시 보내기(분실·링크 만료). */
export const resendAdminSetupEmail = onCall({ secrets: [RESEND_API_KEY] }, async (request) => {
  const by = await requireSuperAdmin(request.auth);
  const { uid } = await staffTarget((request.data ?? {}).uid);
  const user = await admin.auth().getUser(uid);
  if (!user.email) throw new HttpsError("failed-precondition", "계정에 이메일이 없습니다.");
  await sendAdminSetupEmail(user.email, user.displayName ?? user.email);
  await logAdminAccountAction(by, "resend-setup", uid);
  return { ok: true };
});

/** 담당자 계정 정지/해제. 정지하면 즉시 규칙·함수에서 권한이 사라지고 로그인 세션도 끊긴다. */
export const setAdminDisabled = onCall(async (request) => {
  const by = await requireSuperAdmin(request.auth);
  const { uid: rawUid, disabled } = (request.data ?? {}) as { uid?: unknown; disabled?: unknown };
  if (typeof disabled !== "boolean") throw new HttpsError("invalid-argument", "disabled 값이 필요합니다.");
  const { uid } = await staffTarget(rawUid);
  await admin.firestore().collection("admins").doc(uid).update({ disabled });
  await admin.auth().updateUser(uid, { disabled });
  if (disabled) await admin.auth().revokeRefreshTokens(uid);
  await logAdminAccountAction(by, disabled ? "disable" : "enable", uid);
  return { ok: true };
});

/** 담당자 인증 앱 초기화(휴대폰 분실·교체). 다음 로그인 때 다시 등록한다. */
export const resetAdminMfa = onCall(async (request) => {
  const by = await requireSuperAdmin(request.auth);
  const { uid } = await staffTarget((request.data ?? {}).uid);
  await admin.auth().updateUser(uid, { multiFactor: { enrolledFactors: null } });
  await admin.auth().revokeRefreshTokens(uid);
  await logAdminAccountAction(by, "reset-mfa", uid);
  return { ok: true };
});

/** 담당자 계정 삭제(관리자 권한 문서 + 로그인 계정). 되돌릴 수 없다. */
export const deleteAdminAccount = onCall(async (request) => {
  const by = await requireSuperAdmin(request.auth);
  const { uid, data } = await staffTarget((request.data ?? {}).uid);
  await admin.firestore().collection("admins").doc(uid).delete();
  await admin.auth().deleteUser(uid);
  await logAdminAccountAction(by, "delete", uid, { email: data.email ?? null, name: data.name ?? null });
  return { ok: true };
});

/** 허용 IP 목록·내 현재 IP·최근 관리자 로그인 기록. */
export const getAdminAccessConfig = onCall(async (request) => {
  await requireSuperAdmin(request.auth);
  const db = admin.firestore();
  const [config, logs] = await Promise.all([
    db.collection("securityConfig").doc("adminAccess").get(),
    db.collection("adminSignInLogs").orderBy("at", "desc").limit(30).get(),
  ]);
  return {
    allowedIps: (config.data()?.allowedIps as string[] | undefined) ?? [],
    myIp: clientIp(request as RawRequestLike),
    logs: logs.docs.map((d) => {
      const l = d.data();
      return {
        email: l.email ?? null,
        ip: l.ip ?? null,
        allowed: l.allowed === true,
        at: (l.at as FirebaseFirestore.Timestamp | undefined)?.toDate().toISOString() ?? null,
      };
    }),
  };
});

// Cloudflare WAF가 /admin* 경로를 허용 IP 외에는 막는데(scripts/admin-lock/cloudflare.mjs), 그 기준 목록을 이
// 함수가 Firestore 목록과 같게 맞춘다. 토큰은 "계정 필터 목록 편집" 권한 하나만 가진 전용 토큰이다(IP 제한 없음 —
// Cloud Functions의 나가는 IP는 고정이 아니다).
const CF_LIST_TOKEN = defineSecret("CF_LIST_TOKEN");
const CF_ACCOUNT_ID = "0d2405d72fce07aac5c2802e186eb975";
const CF_LIST_NAME = "aura_admin_allow";

/** Cloudflare IP 목록을 ips로 교체한다. 실패해도 Firebase 쪽 허용 목록은 이미 저장된 상태라 오류 대신 false를 돌려준다. */
async function syncCloudflareAllowlist(ips: string[]): Promise<boolean> {
  try {
    const headers = { Authorization: `Bearer ${CF_LIST_TOKEN.value().trim()}`, "Content-Type": "application/json" };
    const base = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/rules/lists`;
    const lists = (await (await fetch(base, { headers })).json()) as { success: boolean; result?: { id: string; name: string }[] };
    const list = lists.result?.find((l) => l.name === CF_LIST_NAME);
    if (!lists.success || !list) {
      console.error("cloudflare list lookup failed", JSON.stringify(lists).slice(0, 500));
      return false;
    }
    const res = await fetch(`${base}/${list.id}/items`, {
      method: "PUT",
      headers,
      body: JSON.stringify(ips.map((ip) => ({ ip }))),
    });
    const body = (await res.json()) as { success: boolean };
    if (!body.success) console.error("cloudflare list update failed", JSON.stringify(body).slice(0, 500));
    return body.success === true;
  } catch (e) {
    console.error("cloudflare sync error", e);
    return false;
  }
}

/** 허용 IP 목록 교체(Firebase 로그인 차단 함수 + Cloudflare WAF 목록). 지금 접속한 IP가 빠지면 최고 관리자 자신이
 *  다음 로그인부터 잠기므로 거부한다. */
export const setAdminAllowedIps = onCall({ secrets: [CF_LIST_TOKEN] }, async (request) => {
  const by = await requireSuperAdmin(request.auth);
  const { ips } = (request.data ?? {}) as { ips?: unknown };
  if (!Array.isArray(ips) || ips.length === 0 || ips.length > 50 || !ips.every(isValidIpEntry)) {
    throw new HttpsError("invalid-argument", "IP 형식이 올바르지 않습니다. (예: 211.227.152.209, 203.0.113.0/24)");
  }
  const list = [...new Set(ips.map((ip) => ip.trim()))];
  const myIp = clientIp(request as RawRequestLike);
  if (!isIpAllowed(myIp, list)) {
    throw new HttpsError(
      "failed-precondition",
      `지금 접속한 IP(${myIp})가 목록에 없으면 다음 로그인부터 잠깁니다. 포함해서 저장해주세요.`
    );
  }
  await admin.firestore().collection("securityConfig").doc("adminAccess").set({
    allowedIps: list,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedBy: by,
  });
  const cloudflareSynced = await syncCloudflareAllowlist(list);
  await logAdminAccountAction(by, "set-allowed-ips", "securityConfig/adminAccess", { allowedIps: list, cloudflareSynced });
  return { allowedIps: list, cloudflareSynced };
});

// ---------------------------------------------------------------------------
// 이수증 — 중고급 이수 장학금이 지급완료된 학생에게 번호를 이어 붙여 이수증을 발급하고, 학생은 관리자가 정한
// 본인확인(비밀번호 재입력·학교 메일 인증번호·휴대전화 뒤 4자리·생년월일)을 모두 통과해야 PDF를 받는다.
//  - PDF는 서버에서만 만든다. 직인이 들어간 배경 양식은 공개 저장소에 올리지 않고 Storage
//    certificateAssets/(클라이언트 규칙 없음 = 접근 불가)에 두어, 빈 양식을 받아 위조하지 못하게 한다.
//  - 번호는 certificateCounters/{사업연도(3월~이듬해 2월)}-{접두어}의 next를 트랜잭션으로 올려 겹치지 않게 매기고, 같은 이수 건이
//    두 번 발급되지 않도록 certificateSourceKeys/{해시}를 함께 만든다.
//  - 생년월일·휴대전화 뒤 4자리처럼 경우의 수가 적은 값은 학생별 실패 횟수를 대조 전에 올려 대입을 막는다.
// ---------------------------------------------------------------------------

const CERT_TEMPLATE_PATHS = { jpg: "certificateAssets/template.jpg", png: "certificateAssets/template.png" } as const;
/** "비밀번호 재입력"으로 인정하는 재인증 후 시간(초) — 학생 화면은 내려받기 직전에 재인증한다. */
const CERT_REAUTH_SECONDS = 5 * 60;
const CERT_GUARD_MAX_FAILURES = 5;
const CERT_GUARD_WINDOW_MS = 30 * 60 * 1000;
const CERT_GUARD_MAX_DAILY_FAILURES = 10;
const CERT_GUARD_DAY_MS = 24 * 60 * 60 * 1000;
/** 한 번에 발급하는 최대 인원 — 트랜잭션 하나의 쓰기 수(인원×2+1)를 넉넉히 한도 안에 둔다. */
const CERT_ISSUE_BATCH = 200;
const CERT_ADMIN_RENDER_MAX = 300;
const CERT_PERIOD_LABEL: Record<string, string> = { day: "하루", week: "7일", month: "30일", total: "전체 기간" };

const certSettingsRef = () => admin.firestore().collection("certificateSettings").doc("config");

async function loadCertificateSettings(): Promise<CertificateSettings> {
  return normalizeSettings((await certSettingsRef().get()).data());
}

let certAssetsCache: { assets: CertificateAssets; version: number } | null = null;

/** 배경 양식(Storage)과 글꼴(함수 소스에 포함)을 읽는다. 양식이 바뀌면 settings.templateUpdatedAt이 바뀌어 다시 읽는다. */
async function loadCertificateAssets(): Promise<CertificateAssets> {
  const version = Number((await certSettingsRef().get()).data()?.templateUpdatedAt ?? 0);
  if (certAssetsCache && certAssetsCache.version === version) return certAssetsCache.assets;
  const bucket = admin.storage().bucket(STORAGE_BUCKET);
  for (const type of ["jpg", "png"] as const) {
    const file = bucket.file(CERT_TEMPLATE_PATHS[type]);
    const [exists] = await file.exists();
    if (!exists) continue;
    const [template] = await file.download();
    const fontDir = path.join(__dirname, "..", "assets", "fonts");
    const assets: CertificateAssets = {
      template,
      templateType: type,
      regularFont: fs.readFileSync(path.join(fontDir, "NotoSansKR-Regular.ttf")),
      boldFont: fs.readFileSync(path.join(fontDir, "NotoSansKR-Bold.ttf")),
    };
    certAssetsCache = { assets, version };
    return assets;
  }
  throw new HttpsError("failed-precondition", "이수증 양식이 아직 등록되지 않았습니다. 사업단에 문의해주세요.");
}

function certificatePrintData(d: FirebaseFirestore.DocumentData): CertificatePrintData {
  return {
    serial: d.serial,
    name: d.name,
    department: d.department,
    studentId: d.studentId,
    course: d.course,
    completionTerm: d.completionTerm,
    level: d.level,
    issueDate: d.issueDate,
  };
}

function formatKst(ms: number): string {
  return new Date(ms).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function studentDownloadTimes(serial: string, tx?: FirebaseFirestore.Transaction): Promise<number[]> {
  const q = admin.firestore().collection("certificateDownloads").where("serial", "==", serial);
  const snap = tx ? await tx.get(q) : await q.get();
  return snap.docs.filter((d) => d.data().actor === "student").map((d) => Number(d.data().at ?? 0));
}

function quotaExceededError(settings: CertificateSettings, nextAvailableAt: number | null): HttpsError {
  const limit = `${CERT_PERIOD_LABEL[settings.limit.period] ?? ""} ${settings.limit.count}회`;
  return new HttpsError(
    "resource-exhausted",
    nextAvailableAt
      ? `내려받기 횟수(${limit})를 모두 사용했습니다. ${formatKst(nextAvailableAt)}부터 다시 받을 수 있습니다.`
      : `내려받기 횟수(${limit})를 모두 사용했습니다. 더 필요하면 사업단에 문의해주세요.`
  );
}

/** 본인확인 실패 횟수를 대조 전에 올린다(동시 요청으로 한도를 넘기지 못하게). 성공하면 clearCertificateGuard로 지운다. */
async function beginCertificateVerification(ref: FirebaseFirestore.DocumentReference): Promise<void> {
  try {
    await runCertificateGuard(ref);
  } catch (e) {
    if (e instanceof HttpsError && e.code === "resource-exhausted") {
      await recordSecurityEvent("cert_verify_locked", "downloadCertificate", { subject: ref.id });
    }
    throw e;
  }
}

async function runCertificateGuard(ref: FirebaseFirestore.DocumentReference): Promise<void> {
  await admin.firestore().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    const now = Date.now();
    const windowStart = Number(d?.windowStart ?? 0);
    const fresh = now - windowStart > CERT_GUARD_WINDOW_MS;
    const failures = fresh ? 0 : Number(d?.failures ?? 0);
    // 30분 한도만 있으면 하루 240번까지 대입할 수 있어(생년월일은 경우의 수가 적다) 하루 한도를 따로 둔다.
    // 하루 실패 수는 성공해도 그동안 쌓인 실패를 지우지 않는다(이번 시도분만 clearCertificateGuard가 되돌린다).
    const dayStart = Number(d?.dayStart ?? 0);
    const freshDay = now - dayStart > CERT_GUARD_DAY_MS;
    const dayFailures = freshDay ? 0 : Number(d?.dayFailures ?? 0);
    if (dayFailures >= CERT_GUARD_MAX_DAILY_FAILURES) {
      throw new HttpsError(
        "resource-exhausted",
        `본인확인 실패가 너무 많아 ${formatKst(dayStart + CERT_GUARD_DAY_MS)}까지 막혔습니다. 급하면 사업단(061-750-5396)에 문의해주세요.`
      );
    }
    if (failures >= CERT_GUARD_MAX_FAILURES) {
      const minutes = Math.max(1, Math.ceil((windowStart + CERT_GUARD_WINDOW_MS - now) / 60000));
      throw new HttpsError("resource-exhausted", `본인확인에 여러 번 실패해 잠시 막혔습니다. ${minutes}분 후에 다시 시도해주세요.`);
    }
    tx.set(ref, {
      failures: failures + 1,
      windowStart: fresh ? now : windowStart,
      dayFailures: dayFailures + 1,
      dayStart: freshDay ? now : dayStart,
    });
  });
}

/** 본인확인 성공 — 이번 시도는 실패가 아니었으므로 30분·하루 실패 수에서 하나씩 되돌린다. */
async function clearCertificateGuard(ref: FirebaseFirestore.DocumentReference): Promise<void> {
  await ref.set(
    { failures: 0, windowStart: 0, dayFailures: admin.firestore.FieldValue.increment(-1) },
    { merge: true }
  );
}

/** 학생 본인의 이수증 목록과 내려받기 조건(본인확인 방법·남은 횟수). */
export const listMyCertificates = onCall(async (request) => {
  const studentId = await requireActiveStudent(request.auth);
  const db = admin.firestore();
  const [settings, certs, contact, secret] = await Promise.all([
    loadCertificateSettings(),
    db.collection("certificates").where("studentId", "==", studentId).get(),
    db.collection("studentContacts").doc(studentId).get(),
    db.collection("certificateSecrets").doc(studentId).get(),
  ]);
  const now = Date.now();
  const certificates = await Promise.all(
    certs.docs
      .filter((d) => d.data().status === "발급")
      .map(async (d) => {
        const c = d.data();
        const quota = remainingDownloads(settings, await studentDownloadTimes(d.id), Number(c.countResetAt ?? 0), now);
        return {
          serial: d.id,
          course: c.course,
          completionTerm: c.completionTerm,
          level: c.level,
          issueDate: c.issueDate,
          downloadBlocked: c.downloadBlocked === true,
          remaining: quota.remaining,
          nextAvailableAt: quota.nextAvailableAt,
        };
      })
  );
  certificates.sort((a, b) => a.serial.localeCompare(b.serial));
  const email = (request.auth!.token.email as string | undefined) ?? "";
  return {
    downloadEnabled: settings.downloadEnabled,
    verification: settings.verification,
    limit: settings.limit,
    hasPhone: contact.exists,
    hasBirthDate: typeof secret.data()?.birthHmac === "string",
    emailMasked: email ? maskEmail(email) : "",
    certificates,
  };
});

/** 이수증 내려받기용 인증번호를 로그인한 계정의 학교 메일로 보낸다. */
export const requestCertificateEmailCode = onCall({ secrets: [RESEND_API_KEY] }, async (request) => {
  const studentId = await requireActiveStudent(request.auth);
  const settings = await loadCertificateSettings();
  if (!settings.downloadEnabled || !settings.verification.emailCode) {
    throw new HttpsError("failed-precondition", "지금은 메일 인증번호를 쓰지 않습니다.");
  }
  const to = request.auth!.token.email as string | undefined;
  if (!to) throw new HttpsError("failed-precondition", "계정에 메일 주소가 없습니다. 사업단에 문의해주세요.");
  const code = await issueEmailCode(admin.firestore().collection("certificateEmailCodes").doc(studentId));
  await sendCodeEmail(to, code, {
    title: "이수증 내려받기",
    note: "본인이 요청하지 않았다면 비밀번호를 바꾸고 사업단(061-750-5396)에 알려주세요.",
  });
  return { sentTo: maskEmail(to) };
});

/** 본인확인을 모두 통과하고 횟수가 남아 있으면 이수증 PDF(base64)를 돌려준다. */
export const downloadCertificate = onCall(
  { secrets: [PHONE_ENC_KEY, BANK_ACCOUNT_ENC_KEY], memory: "512MiB" },
  async (request) => {
    const studentId = await requireActiveStudent(request.auth);
    const { serial, emailCode, phoneLast4, birthDate } = (request.data ?? {}) as Record<string, unknown>;
    if (!isDocId(serial)) throw new HttpsError("invalid-argument", "이수증 번호가 올바르지 않습니다.");
    const db = admin.firestore();
    const settings = await loadCertificateSettings();
    if (!settings.downloadEnabled) {
      throw new HttpsError("failed-precondition", "지금은 이수증 내려받기가 중지되어 있습니다. 사업단에 문의해주세요.");
    }
    const certRef = db.collection("certificates").doc(serial);
    const cert = (await certRef.get()).data();
    if (!cert || cert.studentId !== studentId) throw new HttpsError("not-found", "이수증을 찾을 수 없습니다.");
    if (cert.status !== "발급") throw new HttpsError("failed-precondition", "발급이 취소된 이수증입니다.");
    if (cert.downloadBlocked === true) {
      throw new HttpsError("permission-denied", "이 이수증은 내려받기가 제한되어 있습니다. 사업단에 문의해주세요.");
    }
    const quota = remainingDownloads(settings, await studentDownloadTimes(serial), Number(cert.countResetAt ?? 0), Date.now());
    if (quota.remaining !== null && quota.remaining <= 0) throw quotaExceededError(settings, quota.nextAvailableAt);

    // 등록이 안 돼 있어 통과할 수 없는 경우는 실패 횟수에 넣지 않고 먼저 안내한다.
    const v = settings.verification;
    const contact = v.phoneLast4 ? (await db.collection("studentContacts").doc(studentId).get()).data() : undefined;
    const secret = v.birthDate ? (await db.collection("certificateSecrets").doc(studentId).get()).data() : undefined;
    if (v.phoneLast4 && typeof contact?.phoneEnc !== "string") {
      throw new HttpsError("failed-precondition", "휴대전화번호가 등록되어 있지 않습니다. 마이페이지에서 먼저 등록해주세요.");
    }
    if (v.birthDate && typeof secret?.birthHmac !== "string") {
      throw new HttpsError("failed-precondition", "생년월일이 등록되어 있지 않습니다. 사업단(061-750-5396)에 문의해주세요.");
    }
    if (v.emailCode && (typeof emailCode !== "string" || !/^\d{6}$/.test(emailCode.trim()))) {
      throw new HttpsError("invalid-argument", "메일로 받은 인증번호 6자리를 입력해주세요.");
    }

    const guardRef = db.collection("certificateVerifyGuards").doc(studentId);
    await beginCertificateVerification(guardRef);
    if (v.password && !(Number(request.auth!.token.auth_time) >= nowSeconds() - CERT_REAUTH_SECONDS)) {
      throw new HttpsError("unauthenticated", "비밀번호를 다시 입력해주세요.");
    }
    if (v.phoneLast4) {
      const input = typeof phoneLast4 === "string" ? phoneLast4.replace(/\D/g, "") : "";
      const phone = decryptPhone(contact!.phoneEnc as string);
      if (!/^\d{4}$/.test(input) || !textEqual(phone.slice(-4), input)) {
        throw new HttpsError("permission-denied", "휴대전화번호 뒤 4자리가 일치하지 않습니다.");
      }
    }
    if (v.birthDate) {
      const normalized = normalizeBirthDate(birthDate);
      if (!normalized || !hexEqual(secret!.birthHmac as string, birthDateHmac(PHONE_ENC_KEY.value(), studentId, normalized))) {
        throw new HttpsError("permission-denied", "생년월일이 일치하지 않습니다.");
      }
    }
    // 메일 인증번호는 한 번 쓰면 지워지므로 다른 확인을 모두 통과한 뒤 마지막에 대조한다.
    if (v.emailCode) await checkEmailCode(db.collection("certificateEmailCodes").doc(studentId), emailCode as string, true);
    await clearCertificateGuard(guardRef);

    // 만들다 실패하면 횟수만 줄지 않도록 PDF를 먼저 만들고, 횟수 확인과 기록은 한 트랜잭션에서 한다.
    const pdf = await renderCertificatesPdf([certificatePrintData(cert)], await loadCertificateAssets());
    await db.runTransaction(async (tx) => {
      const fresh = (await tx.get(certRef)).data();
      const times = await studentDownloadTimes(serial, tx);
      const now = Date.now();
      const q = remainingDownloads(settings, times, Number(fresh?.countResetAt ?? 0), now);
      if (q.remaining !== null && q.remaining <= 0) throw quotaExceededError(settings, q.nextAvailableAt);
      tx.create(db.collection("certificateDownloads").doc(), {
        serial,
        studentId,
        actor: "student",
        uid: request.auth!.uid,
        at: now,
        ipHash: clientIpHash(request as RawRequestLike),
        methods: Object.entries(v).filter(([, on]) => on).map(([k]) => k),
      });
      tx.update(certRef, { downloadCount: admin.firestore.FieldValue.increment(1), lastDownloadedAt: now });
    });
    return { fileName: `이수증_${serial}_${cert.name}.pdf`, pdfBase64: Buffer.from(pdf).toString("base64") };
  }
);

const certSourceKeyRef = (key: string) =>
  admin.firestore().collection("certificateSourceKeys").doc(crypto.createHash("sha256").update(key).digest("hex").slice(0, 40));

/**
 * 중고급 이수 장학금 지급완료(scholarshipPayments, type advanced) 중 아직 이수증이 없는 건을 발급한다.
 * 같은 날 발급하는 묶음은 이름 가나다순으로 번호를 매긴다(기존 2026-AIBC-0001~0021과 같은 순서).
 * auto: 지급 관리에서 지급완료 직후 부르는 자동 발급 — 설정에서 자동 발급을 끄면 아무것도 하지 않는다.
 */
export const issueCertificates = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const { keys, issueDate, auto } = (request.data ?? {}) as { keys?: unknown; issueDate?: unknown; auto?: unknown };
  const settings = await loadCertificateSettings();
  if (auto === true && !settings.autoIssue) return { issued: [], skipped: [], remaining: 0, autoDisabled: true };
  if (issueDate !== undefined && !isIsoDate(issueDate)) throw new HttpsError("invalid-argument", "발급일이 올바르지 않습니다.");
  const date = (issueDate as string | undefined) ?? todayKst();
  if (keys !== undefined && (!Array.isArray(keys) || keys.length > 1000 || !keys.every((k) => typeof k === "string"))) {
    throw new HttpsError("invalid-argument", "발급 대상이 올바르지 않습니다.");
  }
  const keyFilter = keys ? new Set(keys as string[]) : null;

  const db = admin.firestore();
  const [pays, apps, trackSnap] = await Promise.all([
    db.collection("scholarshipPayments").where("type", "==", "advanced").get(),
    db.collection("advancedApplications").where("status", "==", "승인").get(),
    db.collection("advancedTracks").get(),
  ]);
  const tracks = trackSnap.docs.map((d) => d.data() as TrackLike);
  const appByKey = new Map(apps.docs.map((d) => [`${d.data().targetSemester}|${d.data().studentId}`, d.data()]));
  const payments = pays.docs
    .map((d) => d.data())
    .filter((p) => !keyFilter || keyFilter.has(`${p.semester}|${p.studentId}`));
  const already = payments.length
    ? await db.getAll(...payments.map((p) => certSourceKeyRef(`${p.semester}|${p.studentId}`)))
    : [];

  const skipped: { key: string; studentId: string; name: string; reason: string }[] = [];
  const candidates: (CertificatePrintData & { sourceKey: string; sourceSemester: string })[] = [];
  payments.forEach((p, i) => {
    if (already[i].exists) return;
    const key = `${p.semester}|${p.studentId}`;
    const app = appByKey.get(key);
    if (!app) {
      skipped.push({ key, studentId: p.studentId, name: p.studentName, reason: "승인된 중고급 이수 신청서가 없습니다." });
      return;
    }
    const track = inferTrack(app as { level: string; department: string }, tracks);
    if (!track) {
      skipped.push({ key, studentId: p.studentId, name: p.studentName, reason: "이수 교과목으로 트랙(과정명)을 알 수 없습니다." });
      return;
    }
    candidates.push({
      sourceKey: key,
      sourceSemester: p.semester,
      serial: "",
      studentId: p.studentId,
      name: (app.studentName as string) || p.studentName,
      department: app.department as string,
      course: courseOf(track.label),
      completionTerm: completionTermOf(p.semester),
      level: app.level as string,
      issueDate: date,
    });
  });
  candidates.sort(compareKoreanNames);
  const batch = candidates.slice(0, CERT_ISSUE_BATCH);
  if (batch.length === 0) return { issued: [], skipped, remaining: 0 };

  const year = businessYearOf(date); // 3월~이듬해 2월 사업연도
  const counterRef = db.collection("certificateCounters").doc(`${year}-${settings.serialPrefix}`);
  const issued = await db.runTransaction(async (tx) => {
    const next = Number((await tx.get(counterRef)).data()?.next ?? 1);
    // 동시에 다른 관리자가 같은 건을 발급했으면 빼고 번호를 매긴다.
    const locks = await tx.getAll(...batch.map((c) => certSourceKeyRef(c.sourceKey)));
    const fresh = batch.filter((_, i) => !locks[i].exists);
    const now = Date.now();
    const result = fresh.map((c, i) => {
      const seq = next + i;
      const serial = formatSerial(year, settings.serialPrefix, seq);
      tx.create(db.collection("certificates").doc(serial), {
        ...c,
        serial,
        year,
        prefix: settings.serialPrefix,
        seq,
        status: "발급",
        downloadBlocked: false,
        downloadCount: 0,
        countResetAt: 0,
        lastDownloadedAt: null,
        createdAt: now,
        createdBy: request.auth!.uid,
      });
      tx.create(certSourceKeyRef(c.sourceKey), { serial, sourceKey: c.sourceKey });
      return { serial, name: c.name, studentId: c.studentId };
    });
    tx.set(counterRef, { next: next + fresh.length, updatedAt: now }, { merge: true });
    return result;
  });
  return { issued, skipped, remaining: candidates.length - batch.length };
});

/** 관리자가 고른 이수증을 한 PDF로 받는다(원본처럼 "이수증_2026-AIBC-0001~0021_21명.pdf"). 받은 기록이 남는다. */
export const renderCertificatesAdmin = onCall({ memory: "1GiB", timeoutSeconds: 120 }, async (request) => {
  await requireAdminAuth(request.auth);
  const { serials } = (request.data ?? {}) as { serials?: unknown };
  if (!Array.isArray(serials) || serials.length === 0 || serials.length > CERT_ADMIN_RENDER_MAX || !serials.every(isDocId)) {
    throw new HttpsError("invalid-argument", `한 번에 1~${CERT_ADMIN_RENDER_MAX}장까지 받을 수 있습니다.`);
  }
  const db = admin.firestore();
  const snaps = await db.getAll(...[...new Set(serials as string[])].map((s) => db.collection("certificates").doc(s)));
  const certs = snaps.filter((s) => s.exists && s.data()!.status === "발급").map((s) => s.data()!);
  if (certs.length === 0) throw new HttpsError("failed-precondition", "받을 수 있는 이수증이 없습니다(발급 취소 제외).");
  certs.sort((a, b) => String(a.serial).localeCompare(String(b.serial)));
  const pdf = await renderCertificatesPdf(certs.map(certificatePrintData), await loadCertificateAssets());
  const now = Date.now();
  const logBatch = db.batch();
  for (const c of certs) {
    logBatch.create(db.collection("certificateDownloads").doc(), {
      serial: c.serial,
      studentId: c.studentId,
      actor: "admin",
      uid: request.auth!.uid,
      at: now,
      ipHash: clientIpHash(request as RawRequestLike),
      methods: [],
    });
  }
  await logBatch.commit();
  return {
    fileName: bundleFileName(certs.map((c) => c.serial as string)),
    pdfBase64: Buffer.from(pdf).toString("base64"),
    skipped: serials.length - certs.length,
  };
});

/** 생년월일 등록·삭제. 원문은 저장하지 않고 서버 키로 만든 HMAC만 certificateSecrets/{학번}에 둔다. */
export const setCertificateBirthDates = onCall({ secrets: [PHONE_ENC_KEY] }, async (request) => {
  await requireAdminAuth(request.auth);
  const { entries, remove } = (request.data ?? {}) as { entries?: unknown; remove?: unknown };
  const list = Array.isArray(entries) ? entries : [];
  const removeList = Array.isArray(remove) ? remove : [];
  if (list.length + removeList.length === 0 || list.length > 1000 || removeList.length > 1000) {
    throw new HttpsError("invalid-argument", "등록할 생년월일이 없습니다.");
  }
  const db = admin.firestore();
  const invalid: { studentId: string; birthDate: string }[] = [];
  const valid: { studentId: string; hmac: string }[] = [];
  for (const e of list as { studentId?: unknown; birthDate?: unknown }[]) {
    const studentId = typeof e?.studentId === "string" ? e.studentId.trim() : "";
    const normalized = normalizeBirthDate(e?.birthDate);
    if (!/^\d{6,12}$/.test(studentId) || !normalized) {
      invalid.push({ studentId, birthDate: typeof e?.birthDate === "string" ? e.birthDate : "" });
      continue;
    }
    valid.push({ studentId, hmac: birthDateHmac(PHONE_ENC_KEY.value(), studentId, normalized) });
  }
  const now = Date.now();
  for (let i = 0; i < valid.length; i += 400) {
    const b = db.batch();
    for (const v of valid.slice(i, i + 400)) {
      b.set(db.collection("certificateSecrets").doc(v.studentId), { birthHmac: v.hmac, updatedAt: now, updatedBy: request.auth!.uid });
    }
    await b.commit();
  }
  const removeIds = (removeList as unknown[]).filter(isDocId);
  for (let i = 0; i < removeIds.length; i += 400) {
    const b = db.batch();
    for (const id of removeIds.slice(i, i + 400)) b.delete(db.collection("certificateSecrets").doc(id));
    await b.commit();
  }
  return { saved: valid.length, removed: removeIds.length, invalid };
});

/** 이수증 관리 화면의 "휴대전화·생년월일 등록 여부" 표시용 — 학번 목록만 내려간다. */
export const listCertificateIdentityStatus = onCall(async (request) => {
  await requireAdminAuth(request.auth);
  const db = admin.firestore();
  const [phones, births] = await Promise.all([
    db.collection("studentContacts").select().get(),
    db.collection("certificateSecrets").select().get(),
  ]);
  return { phoneStudentIds: phones.docs.map((d) => d.id), birthStudentIds: births.docs.map((d) => d.id) };
});

/** 배경 양식(직인 포함 이미지) 교체. 공개 저장소에 두지 않으려고 관리자 화면에서 Storage로 올린다. */
export const uploadCertificateTemplate = onCall({ memory: "512MiB" }, async (request) => {
  await requireAdminAuth(request.auth);
  const { imageBase64 } = (request.data ?? {}) as { imageBase64?: unknown };
  if (typeof imageBase64 !== "string" || imageBase64.length > 12 * 1024 * 1024) {
    throw new HttpsError("invalid-argument", "8MB 이하의 JPG 또는 PNG 이미지를 올려주세요.");
  }
  const buf = Buffer.from(imageBase64, "base64");
  const type = buf[0] === 0xff && buf[1] === 0xd8 ? "jpg" : buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "png" : null;
  if (!type) throw new HttpsError("invalid-argument", "JPG 또는 PNG 이미지만 올릴 수 있습니다.");
  const bucket = admin.storage().bucket(STORAGE_BUCKET);
  await bucket.file(CERT_TEMPLATE_PATHS[type]).save(buf, { contentType: type === "jpg" ? "image/jpeg" : "image/png", resumable: false });
  const other = type === "jpg" ? "png" : "jpg";
  await bucket.file(CERT_TEMPLATE_PATHS[other]).delete().catch(() => undefined);
  const now = Date.now();
  await certSettingsRef().set({ templateUpdatedAt: now, templateUpdatedBy: request.auth!.uid }, { merge: true });
  return { templateUpdatedAt: now };
});

/**
 * 학생·외부인이 올린 파일(증빙·성적증명서·신청서)의 공개 다운로드 토큰을 업로드 1시간 뒤 없앤다.
 * 토큰이 붙은 주소는 Storage 규칙과 상관없이 누구나 열 수 있어, 관리자가 링크를 메신저 등으로 공유하면 영구 공개가
 * 됐다. 화면은 StorageFileLink(로그인 권한으로 받기)로 파일을 열므로 토큰이 없어도 된다. 업로드 직후에는 신청서에
 * 주소를 적기 위해 토큰이 필요해서 1시간을 남긴다. 공개 안내물(programs/)은 건드리지 않는다.
 */
const PRIVATE_FILE_PREFIXES = ["evidence/", "programApplications/", "externalProgramApplications/"];
const FILE_TOKEN_GRACE_MS = 60 * 60 * 1000;

export const revokeFileDownloadTokens = onSchedule(
  { schedule: "every 60 minutes", timeZone: "Asia/Seoul", timeoutSeconds: 540 },
  async () => {
    const bucket = admin.storage().bucket(STORAGE_BUCKET);
    const cutoff = Date.now() - FILE_TOKEN_GRACE_MS;
    let revoked = 0;
    for (const prefix of PRIVATE_FILE_PREFIXES) {
      const [files] = await bucket.getFiles({ prefix });
      for (const file of files) {
        const tokens = file.metadata.metadata?.firebaseStorageDownloadTokens;
        if (!tokens) continue;
        if (new Date(file.metadata.timeCreated ?? 0).getTime() > cutoff) continue;
        await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
        revoked++;
      }
    }
    if (revoked > 0) logger.info("파일 공개 토큰 제거", { revoked });
  }
);

// ─── 보안 로그 (최고 관리자 전용 화면 /admin/security) ─────────────────────────

type SecurityLogTs = FirebaseFirestore.Timestamp | undefined;
const isoOf = (t: SecurityLogTs) => t?.toDate().toISOString() ?? null;

/** 관리자 로그인 IP 기록, 보안 감지 이벤트, 개인정보 열람·내보내기와 관리자 계정 변경 기록을 기간별로 모아 준다. */
export const getSecurityOverview = onCall(async (request) => {
  await requireSuperAdmin(request.auth);
  const days = Number((request.data ?? {}).days);
  if (![1, 7, 30, 90].includes(days)) throw new HttpsError("invalid-argument", "기간은 1·7·30·90일 중 하나입니다.");
  const db = admin.firestore();
  const sinceMs = Date.now() - days * 24 * 60 * 60 * 1000;
  const since = admin.firestore.Timestamp.fromMillis(sinceMs);

  const [signIns, events, studentExports, bankExports, programReveals, externalReveals, accountLogs, admins] = await Promise.all([
    db.collection("adminSignInLogs").where("at", ">=", since).orderBy("at", "desc").limit(500).get(),
    db.collection("securityEvents").where("lastAt", ">=", sinceMs).orderBy("lastAt", "desc").limit(500).get(),
    db.collection("studentInfoExportLogs").where("exportedAt", ">=", since).orderBy("exportedAt", "desc").limit(100).get(),
    db.collection("bankAccountExportLogs").where("exportedAt", ">=", since).orderBy("exportedAt", "desc").limit(100).get(),
    db.collection("programApplicantAccessLogs").where("accessedAt", ">=", since).orderBy("accessedAt", "desc").limit(100).get(),
    db.collection("externalApplicantAccessLogs").where("accessedAt", ">=", since).orderBy("accessedAt", "desc").limit(100).get(),
    db.collection("adminAccountLogs").where("at", ">=", since).orderBy("at", "desc").limit(100).get(),
    db.collection("admins").get(),
  ]);
  const adminEmail = new Map(admins.docs.map((d) => [d.id, (d.data().email as string | undefined) ?? d.id]));

  const dataAccess = [
    ...studentExports.docs.map((d) => {
      const l = d.data();
      return { kind: "학생정보 내보내기", by: l.adminEmail ?? adminEmail.get(l.adminUid) ?? null, count: (l.studentIds as unknown[] | undefined)?.length ?? 0, note: `연락처 ${l.phoneCount ?? 0}·계좌 ${l.bankCount ?? 0}건 포함`, at: isoOf(l.exportedAt) };
    }),
    ...bankExports.docs.map((d) => {
      const l = d.data();
      return { kind: "계좌정보 내보내기(지급용)", by: l.adminEmail ?? adminEmail.get(l.adminUid) ?? null, count: Number(l.matchedCount ?? 0), note: "", at: isoOf(l.exportedAt) };
    }),
    ...programReveals.docs.map((d) => {
      const l = d.data();
      return { kind: "재학생 신청자 정보 열람", by: l.adminEmail ?? adminEmail.get(l.adminUid) ?? null, count: Number(l.revealedCount ?? 0), note: String(l.purpose ?? ""), at: isoOf(l.accessedAt) };
    }),
    ...externalReveals.docs.map((d) => {
      const l = d.data();
      return { kind: "외부인 신청자 정보 열람", by: l.adminEmail ?? adminEmail.get(l.adminUid) ?? null, count: Number(l.revealedCount ?? 0), note: String(l.purpose ?? ""), at: isoOf(l.accessedAt) };
    }),
    ...accountLogs.docs.map((d) => {
      const l = d.data();
      const target = (l.detail as { email?: string } | null)?.email ?? adminEmail.get(l.target) ?? l.target ?? "";
      return { kind: "관리자 계정 변경", by: adminEmail.get(l.by) ?? l.by ?? null, count: 1, note: `${l.action} · ${target}`, at: isoOf(l.at) };
    }),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

  return {
    days,
    signIns: signIns.docs.map((d) => {
      const l = d.data();
      return { email: l.email ?? null, ip: l.ip ?? null, allowed: l.allowed === true, userAgent: l.userAgent ?? null, at: isoOf(l.at) };
    }),
    events: events.docs.map((d) => {
      const e = d.data();
      return {
        type: e.type as string,
        fn: e.fn as string,
        ipMasked: (e.ipMasked as string | null) ?? null,
        subject: (e.subject as string | null) ?? null,
        count: Number(e.count ?? 0),
        firstAt: new Date(Number(e.firstAt ?? 0)).toISOString(),
        lastAt: new Date(Number(e.lastAt ?? 0)).toISOString(),
      };
    }),
    dataAccess,
  };
});

// ─── 학생 로그인 (비밀번호 5회 실패 시 잠금) ───────────────────────────────────

/** Firebase 웹 API 키 — 브라우저에 공개되는 값(apphosting.yaml)이라 비밀이 아니다. 서버에서 비밀번호를 확인할 때 쓴다. */
const FIREBASE_WEB_API_KEY = "AIzaSyDWIG2YnwZIOkLe15gFQt-L7KhHJTBxGRg";
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCKED_MESSAGE =
  "비밀번호를 5회 틀려 계정이 잠겼습니다. 비밀번호 찾기에서 학교 메일 인증 후 새 비밀번호로 바꾸면 다시 이용할 수 있습니다.";

function loginGuardRef(uid: string) {
  return admin.firestore().collection("loginGuards").doc(uid);
}

/**
 * 학생 로그인. 브라우저가 Firebase에 비밀번호를 직접 보내면 서버가 실패를 셀 수 없어서, 이 함수가 대신 비밀번호를 확인하고
 * 연속 실패를 센다. 5회 틀리면 잠그고(loginGuards/{uid}.lockedAt), 잠금은 비밀번호를 새로 정할 때(setStudentPassword) 풀린다.
 * 잠긴 계정은 beforeAdminSignIn이 모든 로그인 경로에서 막는다. 맞으면 커스텀 토큰을 돌려주고 화면이 그 토큰으로 로그인한다.
 * 관리자 계정은 TOTP 2단계 인증이 있는 관리자 로그인 화면만 쓴다.
 */
export const studentSignIn = onCall(
  // 커스텀 토큰 서명(signBlob) 권한이 있는 Admin SDK 서비스 계정으로 실행한다.
  { serviceAccount: "firebase-adminsdk-fbsvc@aura-d2e32.iam.gserviceaccount.com", secrets: [RECAPTCHA_SECRET_KEY] },
  async (request) => {
    const { password } = (request.data ?? {}) as { password?: unknown };
    const email = parseLoginEmail((request.data ?? {}).loginId);
    if (typeof password !== "string" || password.length === 0 || password.length > 128) {
      throw new HttpsError("invalid-argument", "학번(아이디)과 비밀번호를 모두 입력해주세요.");
    }
    await enforceRateLimit(request, "studentSignIn", 60, 10 * 60);

    const user = await admin
      .auth()
      .getUserByEmail(email)
      .catch((e) => {
        if ((e as { code?: string }).code === "auth/user-not-found") return null;
        throw e;
      });
    if (user && looksLikeAdminAccount(user.email, user.customClaims)) {
      throw new HttpsError("failed-precondition", "관리자 계정은 관리자 로그인 화면에서 로그인해주세요.", { reason: "admin" });
    }
    if (user && (await loginGuardRef(user.uid).get()).data()?.lockedAt) {
      throw new HttpsError("permission-denied", LOGIN_LOCKED_MESSAGE, { reason: "locked" });
    }

    // 브라우저의 App Check 토큰을 그대로 넘긴다(나중에 Firebase 인증에 App Check를 강제해도 동작하도록).
    const appCheckToken = (request as RawRequestLike).rawRequest?.headers?.["x-firebase-appcheck"];
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_API_KEY}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(typeof appCheckToken === "string" ? { "X-Firebase-AppCheck": appCheckToken } : {}),
      },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
    });
    if (!res.ok) {
      const code = String(((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? "");
      if (code.startsWith("USER_DISABLED")) {
        throw new HttpsError("failed-precondition", "관리자 승인 대기 중이거나 사용이 중지된 계정입니다. 승인 후 다시 로그인해주세요.", {
          reason: "disabled",
        });
      }
      if (code.startsWith("TOO_MANY_ATTEMPTS_TRY_LATER")) {
        throw new HttpsError("resource-exhausted", "로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요.");
      }
      const wrong = /INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(code);
      if (!wrong) {
        logger.error("studentSignIn: 예상하지 못한 응답", { status: res.status, code });
        throw new HttpsError("unavailable", "로그인을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.");
      }
      if (!user) {
        throw new HttpsError("unauthenticated", "학번(아이디) 또는 비밀번호가 올바르지 않습니다.", { reason: "wrong" });
      }
      const failures = await admin.firestore().runTransaction(async (tx) => {
        const ref = loginGuardRef(user.uid);
        const n = Number((await tx.get(ref)).data()?.failures ?? 0) + 1;
        tx.set(ref, { failures: n, lastFailedAt: Date.now(), ...(n >= LOGIN_MAX_FAILURES ? { lockedAt: Date.now() } : {}) }, { merge: true });
        return n;
      });
      if (failures >= LOGIN_MAX_FAILURES) {
        await recordSecurityEvent("login_locked", "studentSignIn", { request, subject: email });
        throw new HttpsError("permission-denied", LOGIN_LOCKED_MESSAGE, { reason: "locked" });
      }
      const remaining = LOGIN_MAX_FAILURES - failures;
      throw new HttpsError(
        "unauthenticated",
        `학번(아이디) 또는 비밀번호가 올바르지 않습니다. ${remaining}번 더 틀리면 계정이 잠깁니다.`,
        { reason: "wrong", remaining }
      );
    }

    if (!user) throw new HttpsError("unavailable", "로그인을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.");
    await loginGuardRef(user.uid).delete();
    return { token: await admin.auth().createCustomToken(user.uid) };
  }
);

// ─── IP별 호출 횟수 제한 설정 (최고 관리자 "보안 로그" 화면) ─────────────────────

/**
 * 로그인 없이 부르는 기능을 묶음별로 나눈 IP별 호출 한도. 학교 와이파이·기숙사처럼 수백 명이 공인 IP 하나를 함께 쓰므로
 * 기본값은 넉넉하게 잡는다. min은 실수로 너무 낮춰 정상 학생이 막히지 않게 하는 하한이다.
 */
const RATE_LIMIT_CATEGORIES = {
  login: { label: "학생 로그인", fns: ["studentSignIn"], limit: 60, windowMinutes: 10, recommended: "10분 30~60회", min: 10 },
  email: {
    label: "인증메일 발송",
    fns: ["requestRegistrationCode", "requestEmailAccountCode", "requestPasswordResetCode"],
    limit: 30,
    windowMinutes: 10,
    recommended: "10분 10~30회",
    min: 3,
  },
  signup: {
    label: "가입·신청 제출",
    fns: ["registerStudent", "submitEmailAccountRequest", "submitExternalApplication"],
    limit: 30,
    windowMinutes: 10,
    recommended: "10분 20~30회",
    min: 5,
  },
  lookup: {
    label: "조회·확인(외부인 조회 등)",
    fns: ["checkPrivacyConsent", "hasPendingStudentRegistration", "lookupExternalApplications", "cancelExternalApplication"],
    limit: 30,
    windowMinutes: 10,
    recommended: "10분 20~30회",
    min: 5,
  },
  visit: { label: "방문·조회수 집계", fns: ["recordVisit", "recordProgramView", "recordAnnouncementView"], limit: 200, windowMinutes: 10, recommended: "10분 200~300회", min: 50 },
} as const;
type RateLimitCategory = keyof typeof RATE_LIMIT_CATEGORIES;

interface RateLimitConfig {
  limits: Partial<Record<RateLimitCategory, { limit: number; windowMinutes: number }>>;
  blockedIps: string[];
}

const rateLimitConfigRef = () => admin.firestore().collection("securityConfig").doc("rateLimits");
let rateLimitConfigCache: { config: RateLimitConfig; at: number } | null = null;

/** 설정은 1분 동안 함수 인스턴스에 캐시한다(호출마다 문서를 읽지 않게). 읽기 실패 시 기본값으로 동작한다. */
async function loadRateLimitConfig(): Promise<RateLimitConfig> {
  if (rateLimitConfigCache && Date.now() - rateLimitConfigCache.at < 60_000) return rateLimitConfigCache.config;
  const d = await rateLimitConfigRef()
    .get()
    .then((s) => s.data())
    .catch(() => undefined);
  const config: RateLimitConfig = {
    limits: (d?.limits as RateLimitConfig["limits"] | undefined) ?? {},
    blockedIps: Array.isArray(d?.blockedIps) ? (d!.blockedIps as string[]) : [],
  };
  rateLimitConfigCache = { config, at: Date.now() };
  return config;
}

function rateLimitCategoryOf(fn: string): RateLimitCategory | null {
  for (const [key, c] of Object.entries(RATE_LIMIT_CATEGORIES)) {
    if ((c.fns as readonly string[]).includes(fn)) return key as RateLimitCategory;
  }
  return null;
}

async function rateLimitOverride(fn: string): Promise<{ limit: number; windowMinutes: number } | null> {
  const cat = rateLimitCategoryOf(fn);
  if (!cat) return null;
  return (await loadRateLimitConfig()).limits[cat] ?? null;
}

async function isBlockedIp(request: RawRequestLike, fn: string): Promise<boolean> {
  const { blockedIps } = await loadRateLimitConfig();
  if (blockedIps.length === 0 || !isIpAllowed(clientIp(request), blockedIps)) return false;
  await recordSecurityEvent("ip_blocked", fn, { request });
  return true;
}

/** 현재 설정·기본값·권장값과 내 IP. */
export const getRateLimitConfig = onCall(async (request) => {
  await requireSuperAdmin(request.auth);
  const config = await rateLimitConfigRef()
    .get()
    .then((s) => s.data());
  const limits = (config?.limits ?? {}) as RateLimitConfig["limits"];
  return {
    categories: (Object.keys(RATE_LIMIT_CATEGORIES) as RateLimitCategory[]).map((key) => {
      const c = RATE_LIMIT_CATEGORIES[key];
      return {
        key,
        label: c.label,
        fns: [...c.fns],
        defaultLimit: c.limit,
        defaultWindowMinutes: c.windowMinutes,
        recommended: c.recommended,
        min: c.min,
        limit: limits[key]?.limit ?? c.limit,
        windowMinutes: limits[key]?.windowMinutes ?? c.windowMinutes,
        custom: !!limits[key],
      };
    }),
    blockedIps: Array.isArray(config?.blockedIps) ? (config!.blockedIps as string[]) : [],
    myIp: clientIp(request as RawRequestLike),
  };
});

/** 묶음별 한도와 차단 IP 목록을 저장한다. 값은 하한·상한 안에서만 받는다. 1분 안에 모든 함수에 반영된다. */
export const setRateLimitConfig = onCall(async (request) => {
  const by = await requireSuperAdmin(request.auth);
  const { limits, blockedIps } = (request.data ?? {}) as { limits?: unknown; blockedIps?: unknown };
  const clean: RateLimitConfig["limits"] = {};
  if (limits && typeof limits === "object") {
    for (const [key, v] of Object.entries(limits as Record<string, unknown>)) {
      if (!(key in RATE_LIMIT_CATEGORIES)) throw new HttpsError("invalid-argument", `알 수 없는 항목입니다: ${key}`);
      const c = RATE_LIMIT_CATEGORIES[key as RateLimitCategory];
      const { limit, windowMinutes } = (v ?? {}) as { limit?: unknown; windowMinutes?: unknown };
      if (!Number.isInteger(limit) || (limit as number) < c.min || (limit as number) > 1000) {
        throw new HttpsError("invalid-argument", `${c.label}: 횟수는 ${c.min}~1000 사이로 정해주세요.`);
      }
      if (!Number.isInteger(windowMinutes) || (windowMinutes as number) < 1 || (windowMinutes as number) > 1440) {
        throw new HttpsError("invalid-argument", `${c.label}: 시간은 1~1440분 사이로 정해주세요.`);
      }
      // 기본값과 같으면 저장하지 않는다(기본값이 바뀌면 따라가도록).
      if (limit === c.limit && windowMinutes === c.windowMinutes) continue;
      clean[key as RateLimitCategory] = { limit: limit as number, windowMinutes: windowMinutes as number };
    }
  }
  const ips = blockedIps === undefined ? [] : blockedIps;
  if (!Array.isArray(ips) || ips.length > 200 || !ips.every(isValidIpEntry)) {
    throw new HttpsError("invalid-argument", "차단 IP 형식이 올바르지 않습니다. (예: 203.0.113.7, 203.0.113.0/24) 최대 200개");
  }
  const list = [...new Set(ips.map((ip) => ip.trim()))];
  const myIp = clientIp(request as RawRequestLike);
  if (list.length > 0 && isIpAllowed(myIp, list)) {
    throw new HttpsError("failed-precondition", `지금 접속한 IP(${myIp})가 차단 목록에 들어 있습니다. 사무실이 막히지 않게 빼고 저장해주세요.`);
  }
  await rateLimitConfigRef().set({ limits: clean, blockedIps: list, updatedAt: admin.firestore.FieldValue.serverTimestamp(), updatedBy: by });
  rateLimitConfigCache = null;
  await logAdminAccountAction(by, "set-rate-limits", "securityConfig/rateLimits", { limits: clean, blockedIps: list });
  return { ok: true };
});
