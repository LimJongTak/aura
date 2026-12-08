# 관리자 접근 잠금 (admin-lock)

관리자 권한 = **admin 클레임 + TOTP 2단계 로그인 + 로그인 후 12시간 이내 + `admins/{uid}` 문서**
(firestore.rules·storage.rules `isAdmin()`, functions `requireAdminAuth`).
관리자 로그인은 **허용 IP에서만** 가능 (`beforeAdminSignIn` 차단 함수, `securityConfig/adminAccess.allowedIps`).

관리자 데이터는 브라우저가 Firestore·Functions(googleapis.com)를 직접 호출하므로 Cloudflare를 거치지 않는다.
실제 보호는 위 서버측 조건이고, Cloudflare(WAF·Access)와 `src/proxy.ts`는 관리자 화면 노출을 줄이는 보조 수단이다.

## 처음 적용 순서 (순서가 바뀌면 관리자가 잠김)

1. 콘솔 Authentication > 설정 > **Identity Platform으로 업그레이드** (차단 함수·MFA에 필요)
2. `node scripts/admin-lock/configure-admin-access.mjs --set <허용 IP...>`
3. `node scripts/admin-lock/enable-totp-mfa.mjs --apply`
4. main 머지·푸시(App Hosting 자동 배포) — 새 로그인 화면이 올라간 뒤에:
   - `node scripts/admin-lock/set-admin-claims.mjs --apply [--email-for <uid>=<실제 이메일>]`
     (이전 로그인 화면은 아이디 뒤에 @aura.local을 붙이므로, 이메일 변경은 새 화면 배포 후에)
   - `node scripts/admin-lock/rotate-admin-password.mjs <관리자 이메일> --random-and-reset`
     (기존 비밀번호 즉시 무효화 + 재설정 메일 발송 → 관리자가 메일에서 새 비밀번호 설정)
5. 관리자 로그인 → 2단계 등록 화면에서 인증 앱 등록 → OTP로 다시 로그인
6. 규칙·함수 배포: `NODE_OPTIONS=--dns-result-order=ipv4first npx firebase deploy --only functions,firestore:rules,storage`
7. 차단 함수 배포 후 `gcloud run services get-iam-policy beforeadminsignin` 확인(첫 배포가 IAM 없이 끝나는 경우가 있었음)
8. (선택) `CLOUDFLARE_API_TOKEN=... node scripts/admin-lock/cloudflare.mjs apply --ips <IP> [--email <메일>] [--proxy]`
   Access를 쓰면 출력된 `CF_ACCESS_TEAM_DOMAIN`·`CF_ACCESS_AUD`를 apphosting.yaml env에 추가

## 운영

- 허용 IP 변경: `configure-admin-access.mjs --set ...` (+ Cloudflare 사용 시 `cloudflare.mjs apply --ips ...`)
- 로그인 기록 확인: `configure-admin-access.mjs` (인자 없이)
- 관리자 추가: Auth 계정 생성 → `admins/{uid}` 문서 생성 → `set-admin-claims.mjs --apply`
- 관리자 회수: `set-admin-claims.mjs --apply --revoke <uid>`
- 인증 앱 분실: 콘솔 Authentication > 사용자 > 해당 계정의 2단계 인증 해제 후 다시 등록
- Cloudflare 되돌리기: `cloudflare.mjs rollback`

## 기기 인증서 (사무실 밖 휴대폰·PC)

- Cloudflare WAF: `/admin*`은 **허용 IP 또는 유효한 기기 인증서(mTLS)**면 통과 (`cloudflare.mjs mtls`).
- Firebase 로그인 IP 검사는 `securityConfig/adminAccess.ipMode` — 기본 `"alert"`(허용 IP 밖 로그인은 통과 +
  본인·최고 관리자에게 알림 메일), `"block"`이면 허용 IP 밖 관리자 로그인 차단.
- 발급(토큰: `aura-device-mtls` 롤 → 복사, 권한 = scnuai.com SSL 및 인증서 편집·WAF 편집·영역 읽기, 사무실 IP 전용):
  `cloudflare.mjs cert-new <영문이름> "$env:USERPROFILE\aura-device-certs"` → 비밀번호 입력 → `<이름>.p12`
  (OPENSSL 환경변수로 `C:\Program Files\Git\usr\bin\openssl.exe` 지정. 안드로이드 호환 3DES/SHA1 형식으로 만든다)
- 취소: `cert-list` → `cert-revoke <id>`
- **HTTP/3(QUIC)은 꺼 둘 것** — 크롬이 HTTP/3로 붙으면 클라이언트 인증서를 보내지 않아 막힌다.
- 카카오톡 등 앱 내 브라우저는 인증서를 못 쓴다 → 크롬·삼성 인터넷·Safari로 접속.
- 사용자용 안내 PDF: `docs/admin-guides/*.html` → `public/admin/guides/*.pdf`
  (`chrome --headless=new --no-pdf-header-footer --print-to-pdf=<pdf> file:///D:/aura/docs/admin-guides/<html>`)
