import type { NextConfig } from "next";

// CSP는 연결 대상(connect-src)은 제한하지 않는다 — Firebase Auth/Firestore/Storage/Functions가
// 여러 googleapis.com 호스트로 XHR을 보내 허용 목록이 얕지 않아, 잘못 막으면 조용히 로그인/제출이
// 깨진다. 스크립트는 이 사이트에서 내려준 것만 실행되게 한다(script-src 'self') — 외부 스크립트를
// 쓰는 곳이 없어서, XSS가 생기더라도 외부 서버의 악성 스크립트를 불러오지 못한다.
//
// 'unsafe-inline'은 남긴다: Next.js가 정적 페이지에 인라인 스크립트(RSC 데이터)를 넣는데, 이를 허용하는 다른 방법은
// nonce(모든 페이지를 매 요청 동적 렌더링)뿐이다. 실험 기능인 SRI(experimental.sri)는 외부 청크에만 해시를 붙이고
// 인라인 스크립트는 그대로라, 2026-12 시험 빌드에서 'unsafe-inline'을 빼자 모든 페이지가 하이드레이션되지 않았다.
// 대신 인라인 "이벤트 속성"(onclick="..." 등)은 막는다(script-src-attr 'none') — React는 속성으로 핸들러를 달지
// 않아 영향이 없고, HTML이 주입돼도 속성 기반 스크립트는 실행되지 않는다.
//
// App Check(reCAPTCHA Enterprise) 키나 reCAPTCHA v3 키가 설정된 빌드에서만 reCAPTCHA 스크립트·프레임 출처를 더한다.
// 개발 서버는 React 디버깅에 eval이 필요해 'unsafe-eval'을 더한다.
// 나머지는 기능에 영향 없이 공격면만 줄이는 지시어(플러그인 차단, <base> 변조 차단, 폼 외부 전송
// 차단, 허용한 곳 외 iframe 차단, 다른 사이트의 iframe 삽입 차단, http 자원 자동 https 승격)다.
const isDev = process.env.NODE_ENV === "development";
const recaptcha =
  process.env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY || process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY
  ? " https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/"
  : "";
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ? ` https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}` : "";

const contentSecurityPolicy = [
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${recaptcha}`,
  "script-src-attr 'none'",
  `frame-src 'self'${authDomain}${recaptcha ? " https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // 다른 사이트 창이 window.opener로 이 사이트 창을 조작하지 못하게 한다.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // 응답 헤더에 프레임워크(x-powered-by: Next.js)를 알리지 않는다.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
