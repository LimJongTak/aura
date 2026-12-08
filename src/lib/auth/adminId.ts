const ADMIN_EMAIL_DOMAIN = "aura.local";

/** 관리자 로그인 화면은 아이디만 입력받고, 내부적으로는 Firebase Auth 이메일 계정으로 매핑한다.
 *  실제 이메일 주소를 쓰는 관리자 계정은 이메일 전체를 입력하면 그대로 쓴다. */
export function toAdminEmail(id: string): string {
  const trimmed = id.trim().toLowerCase();
  return trimmed.includes("@") ? trimmed : `${trimmed}@${ADMIN_EMAIL_DOMAIN}`;
}
