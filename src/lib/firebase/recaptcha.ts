import type { HttpsCallable, HttpsCallableResult } from "firebase/functions";

// reCAPTCHA v3(점수 방식) — 화면에 체크박스는 없고, 로그인 없이 부르는 함수를 호출할 때마다 그 함수 이름을 action으로
// 토큰을 받아 호출 데이터의 recaptchaToken에 실어 보낸다. 서버(functions enforceRateLimit → recaptchaPassed)가
// 구글에 토큰·action·점수를 확인한다. 키가 없으면(로컬 개발 등) 토큰 없이 보내고, 서버의 RECAPTCHA_MODE가 처리를 정한다.
//
// App Check가 같은 페이지에 reCAPTCHA Enterprise 스크립트(window.grecaptcha.enterprise)를 이미 올려 두므로,
// 이 스크립트가 window.grecaptcha를 덮어써 enterprise가 사라지면 다시 붙여 준다(App Check 토큰 갱신이 그걸 쓴다).
const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

type Grecaptcha = {
  ready: (cb: () => void) => void;
  execute: (key: string, opts: { action: string }) => Promise<string>;
  enterprise?: unknown;
};
type RecaptchaWindow = Window & { grecaptcha?: Grecaptcha };

let loading: Promise<Grecaptcha | null> | null = null;

function loadRecaptcha(): Promise<Grecaptcha | null> {
  if (!siteKey || typeof window === "undefined") return Promise.resolve(null);
  if (loading) return loading;
  const w = window as RecaptchaWindow;
  const enterprise = w.grecaptcha?.enterprise;
  loading = new Promise<Grecaptcha | null>((resolve) => {
    const script = document.createElement("script");
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
    script.async = true;
    script.onload = () => {
      const g = w.grecaptcha;
      if (!g || typeof g.ready !== "function") return resolve(null);
      g.ready(() => {
        const cur = w.grecaptcha;
        const enterpriseNow = w.grecaptcha?.enterprise ?? enterprise;
        if (cur && enterpriseNow && !cur.enterprise) cur.enterprise = enterpriseNow;
        resolve(cur ?? g);
      });
    };
    script.onerror = () => {
      loading = null; // 네트워크가 잠깐 끊겼던 경우 다음 호출에서 다시 시도한다.
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** action(=서버 함수 이름)용 토큰. 실패해도 예외를 던지지 않고 undefined — 막을지는 서버가 정한다. */
export async function getRecaptchaToken(action: string): Promise<string | undefined> {
  try {
    const g = await Promise.race([
      loadRecaptcha(),
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ]);
    if (!g || !siteKey) return undefined;
    return await Promise.race([
      g.execute(siteKey, { action }),
      new Promise<undefined>((r) => setTimeout(() => r(undefined), 8000)),
    ]);
  } catch {
    return undefined;
  }
}

/** 페이지를 열 때 미리 불러 두면 첫 제출이 빨라지고, v3 점수에 쓰이는 페이지 내 동작 신호도 더 모인다. */
export function preloadRecaptcha(): void {
  void loadRecaptcha();
}

/**
 * httpsCallable을 감싸 호출마다 reCAPTCHA 토큰을 붙인다. action은 서버 함수 이름과 같아야 한다(서버가 대조한다).
 * 예: withRecaptcha(httpsCallable(functions, "studentSignIn"), "studentSignIn")
 */
export function withRecaptcha<Req, Res>(
  callable: HttpsCallable<Req, Res>,
  action: string
): (data: Req) => Promise<HttpsCallableResult<Res>> {
  return async (data: Req) => {
    const recaptchaToken = await getRecaptchaToken(action);
    const payload = (recaptchaToken ? { ...(data as object), recaptchaToken } : data) as Req;
    return callable(payload);
  };
}
