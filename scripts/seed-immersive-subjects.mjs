// apply-advanced 페이지에 하드코딩돼 있던 몰입형 교과목명 목록을 Firestore
// immersiveSubjects 컬렉션으로 1회 이관하는 스크립트.
//
// 사용법: npm run seed-immersive-subjects
// (gcloud 로그인 필요 — scripts/_firebaseAdmin.mjs 상단 안내 참고)
//
// 문서 ID를 고정해 idempotent하게 만들었다 — 여러 번 실행해도 덮어쓰기만 될 뿐
// 중복 생성되지 않는다. 이후 목록 관리는 /admin/advanced-tracks에서 한다.

import admin from "firebase-admin";
import { initFirebaseAdmin } from "./_firebaseAdmin.mjs";

initFirebaseAdmin(admin);
const db = admin.firestore();

const SUBJECTS = [
  { id: "megazone-cloud-bootcamp-1", name: "메가존클라우드부트캠프1", order: 0 },
  { id: "naver-cloud-bootcamp-1", name: "네이버클라우드부트캠프1", order: 1 },
  { id: "megazone-cloud-bootcamp-2", name: "메가존클라우드부트캠프2", order: 2 },
  { id: "naver-cloud-bootcamp-2", name: "네이버클라우드부트캠프2", order: 3 },
];

for (const { id, ...data } of SUBJECTS) {
  await db.collection("immersiveSubjects").doc(id).set(data);
  console.log(`✔ ${data.name} (${id})`);
}

console.log("done.");
