// 트랙별 신청 가능 학과(AdvancedTrack.eligibleDepartment)를 기존 advancedTracks
// 문서(core/energy/physical)에 채워 넣는 1회성 마이그레이션 스크립트.
//
// 사용법: node scripts/backfill-track-eligible-departments.mjs
// (gcloud 로그인 필요 — scripts/_firebaseAdmin.mjs 상단 안내 참고)

import admin from "firebase-admin";
import { initFirebaseAdmin } from "./_firebaseAdmin.mjs";

initFirebaseAdmin(admin);
const db = admin.firestore();

const ELIGIBLE_DEPARTMENT_BY_TRACK_ID = {
  core: "인공지능공학전공",
  energy: "전기공학전공",
  physical: "전자공학전공",
};

for (const [id, eligibleDepartment] of Object.entries(ELIGIBLE_DEPARTMENT_BY_TRACK_ID)) {
  await db.collection("advancedTracks").doc(id).update({ eligibleDepartment });
  console.log(`✔ ${id} → ${eligibleDepartment}`);
}

console.log("done.");
