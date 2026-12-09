// scripts/* 공통: Admin SDK 초기화.
//
// 기본은 "관리자 본인의 Google 로그인"(Application Default Credentials)을 쓴다 — 만료 없는 서비스 계정 키 파일을
// PC에 두지 않기 위해서다. 처음 한 번만 아래를 실행해 두면 된다(로그인 정보는 언제든 revoke로 지울 수 있다).
//   gcloud auth application-default login
//   gcloud auth application-default set-quota-project aura-d2e32
//
// 예외적으로 키 파일이 필요하면 GOOGLE_APPLICATION_CREDENTIALS에 경로를 주거나 저장소 루트에
// serviceAccountKey.json을 잠깐 두고 쓴 뒤 지운다(git에는 올라가지 않는다).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const PROJECT_ID = "aura-d2e32";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export function initFirebaseAdmin(admin) {
  if (admin.apps.length > 0) return admin.app();
  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(ROOT, "serviceAccountKey.json");
  if (existsSync(keyPath)) {
    const key = JSON.parse(readFileSync(keyPath, "utf-8"));
    if (key.type === "service_account") {
      return admin.initializeApp({ credential: admin.credential.cert(key), projectId: PROJECT_ID });
    }
  }
  // Firebase Auth 관리 API는 사용자 로그인으로 부를 때 요금·할당량을 계산할 프로젝트를 요구한다.
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= PROJECT_ID;
  return admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: PROJECT_ID });
}
