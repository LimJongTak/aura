// scripts/admin-lock/* 공통: Admin SDK를 초기화한다(인증은 scripts/_firebaseAdmin.mjs 참고).
import admin from "firebase-admin";
import { initFirebaseAdmin } from "../_firebaseAdmin.mjs";

initFirebaseAdmin(admin);

export { admin };

/** admins/{uid} 문서가 있는 관리자 uid 목록. */
export async function adminUids() {
  const snap = await admin.firestore().collection("admins").get();
  return snap.docs.map((d) => d.id);
}
