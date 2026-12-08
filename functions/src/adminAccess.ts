/** 관리자 접근 제한의 순수 판정 로직. Firestore·네트워크 없이 단위 테스트할 수 있게 index.ts와 분리한다. */

/** 관리자 세션 최대 유지 시간(초). 이보다 오래전에 로그인한 토큰은 관리자 권한을 인정하지 않는다 —
 *  허용 IP 확인(beforeUserSignedIn)은 로그인할 때만 돌고 토큰 갱신(refresh) 때는 돌지 않아서, 허용된 곳에서
 *  받은 refresh token이 유출되면 다른 곳에서 무기한 쓸 수 있기 때문이다. firestore.rules·storage.rules의
 *  isAdmin()과 같은 값(12시간)을 쓴다. */
export const ADMIN_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

/** 관리자 계정 이메일 도메인(로그인 화면에서 아이디만 받아 붙이는 가상 도메인). */
export const ADMIN_EMAIL_DOMAIN = "@aura.local";

function ipv4ToInt(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

/** "::ffff:1.2.3.4" 같은 IPv4-mapped IPv6를 IPv4로, 그 밖의 IPv6는 소문자로 맞춘다. */
export function normalizeIp(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(trimmed);
  return mapped ? mapped[1] : trimmed;
}

/** 허용 목록 한 항목(IPv4, IPv4 CIDR, 또는 정확한 IPv6)에 IP가 해당하는지. 형식이 틀린 항목은 무엇과도 맞지 않는다. */
function matchesEntry(ip: string, entry: string): boolean {
  const e = normalizeIp(entry);
  if (!e) return false;
  const slash = e.indexOf("/");
  if (slash === -1) return e === ip;
  const base = ipv4ToInt(e.slice(0, slash));
  const bitsText = e.slice(slash + 1);
  if (base === null || !/^\d{1,2}$/.test(bitsText)) return false;
  const bits = Number(bitsText);
  if (bits > 32) return false;
  const target = ipv4ToInt(ip);
  if (target === null) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (base & mask) === (target & mask);
}

/** 허용 목록이 비었거나 배열이 아니면 아무도 허용하지 않는다(설정 누락 시 열리지 않고 닫힌다). */
export function isIpAllowed(rawIp: unknown, allowlist: unknown): boolean {
  if (typeof rawIp !== "string" || !rawIp.trim()) return false;
  if (!Array.isArray(allowlist) || allowlist.length === 0) return false;
  const ip = normalizeIp(rawIp);
  return allowlist.some((entry) => typeof entry === "string" && matchesEntry(ip, entry));
}

/** 로그인하려는 계정이 관리자 계정인지 — 관리자 클레임이 있거나 관리자 전용 이메일 도메인이면 관리자로 본다.
 *  (admins/{uid} 문서 존재 여부는 Firestore 조회가 필요해 index.ts에서 따로 확인한다.) */
export function looksLikeAdminAccount(email: unknown, customClaims: unknown): boolean {
  if (customClaims && typeof customClaims === "object" && (customClaims as Record<string, unknown>).admin === true) {
    return true;
  }
  return typeof email === "string" && email.toLowerCase().endsWith(ADMIN_EMAIL_DOMAIN);
}

/** 관리자 함수 호출 토큰이 관리자 조건(클레임·2단계 인증·로그인 후 경과 시간)을 모두 갖췄는지.
 *  통과하면 null, 아니면 거부 사유를 돌려준다. */
export function adminTokenProblem(token: Record<string, unknown> | undefined, nowSeconds: number): string | null {
  if (!token) return "로그인이 필요합니다.";
  if (token.admin !== true) return "관리자 권한이 없습니다.";
  const firebase = token.firebase as Record<string, unknown> | undefined;
  if (firebase?.sign_in_second_factor !== "totp") return "관리자는 2단계 인증(OTP)으로 로그인해야 합니다.";
  const authTime = typeof token.auth_time === "number" ? token.auth_time : 0;
  if (nowSeconds - authTime > ADMIN_SESSION_MAX_AGE_SECONDS) return "관리자 로그인이 만료되었습니다. 다시 로그인해주세요.";
  return null;
}
