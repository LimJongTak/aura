// reCAPTCHA v3 안내 문구. App Check(Enterprise)와 v3가 같은 reCAPTCHA 라이브러리를 쓰면서 페이지에 배지를 하나만 두는데,
// 캐시된 새로고침에서는 App Check 배지(숨은 상자 안)가 그 자리를 차지해 v3 배지가 보이지 않는다. 그래서 배지는 전부 숨기고
// (globals.css) 구글이 허용하는 방식대로 reCAPTCHA를 쓰는 폼마다 이 문구를 보여 준다.
export function RecaptchaNotice({ className = "" }: { className?: string }) {
  return (
    <p className={`mt-4 text-center text-[11px] leading-relaxed text-muted ${className}`}>
      이 사이트는 reCAPTCHA로 보호되며 Google{" "}
      <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="underline">
        개인정보처리방침
      </a>
      과{" "}
      <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer" className="underline">
        서비스 약관
      </a>
      이 적용됩니다.
    </p>
  );
}
