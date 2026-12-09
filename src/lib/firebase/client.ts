import { type FirebaseApp, getApps, initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { type Auth, getAuth } from "firebase/auth";
import { type Firestore, getFirestore } from "firebase/firestore";
import { type FirebaseStorage, getStorage } from "firebase/storage";
import { type Functions, getFunctions } from "firebase/functions";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const firebaseConfigured = Object.values(firebaseConfig).every((v) => !!v);

function getFirebaseApp(): FirebaseApp {
  const apps = getApps();
  if (apps.length > 0) return apps[0];
  return initializeApp(firebaseConfig);
}

// Firebase Auth validates apiKey eagerly, which would crash next build's SSR
// pass whenever .env.local isn't filled in. All real reads/writes happen
// inside useEffect/event handlers post-mount, so it's safe to defer actual
// SDK init to the browser.
const isBrowser = typeof window !== "undefined";
const canInit = isBrowser && firebaseConfigured;

export const firebaseApp = canInit ? getFirebaseApp() : (undefined as unknown as FirebaseApp);

// App Check(reCAPTCHA Enterprise): 이 사이트의 실제 브라우저에서 온 호출임을 Cloud Functions에 증명한다 —
// 로그인 없이 부르는 함수(인증 메일 발송·외부인 신청 등)를 봇이 대량으로 부르지 못하게 하는 용도.
// 키가 없으면(로컬 개발 등) 켜지 않는다. 서버의 확인 강도는 functions의 APP_CHECK_MODE로 정한다.
const appCheckSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY;
if (canInit && appCheckSiteKey) {
  initializeAppCheck(firebaseApp, {
    provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}
export const auth: Auth = canInit ? getAuth(firebaseApp) : (undefined as unknown as Auth);
if (canInit) auth.languageCode = "ko";
export const db: Firestore = canInit ? getFirestore(firebaseApp) : (undefined as unknown as Firestore);
export const storage: FirebaseStorage = canInit
  ? getStorage(firebaseApp)
  : (undefined as unknown as FirebaseStorage);
export const functions: Functions = canInit
  ? getFunctions(firebaseApp, "asia-northeast3")
  : (undefined as unknown as Functions);
