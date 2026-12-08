// scripts/admin-lock/* 공통: serviceAccountKey.json으로 Admin SDK를 초기화한다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import admin from "firebase-admin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVICE_ACCOUNT_PATH =
  process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, "..", "..", "serviceAccountKey.json");

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(readFileSync(SERVICE_ACCOUNT_PATH, "utf-8"))) });

export { admin };

/** admins/{uid} 문서가 있는 관리자 uid 목록. */
export async function adminUids() {
  const snap = await admin.firestore().collection("admins").get();
  return snap.docs.map((d) => d.id);
}
