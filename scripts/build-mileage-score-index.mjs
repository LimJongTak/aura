// 활동기준(activityStandards)에서 "구분|활동명" → 점수 색인을 만들어 mileageScoreIndex/current에 저장한다.
// firestore.rules의 matchesStandardScore가 학생 신청 점수를 이 색인과 대조한다 — 기준표를 바꾼 뒤에는 꼭 다시 실행.
//   node scripts/build-mileage-score-index.mjs
import { createRequire } from "node:module";
import { initFirebaseAdmin } from "./_firebaseAdmin.mjs";

const require = createRequire(new URL("../functions/package.json", import.meta.url));
const admin = require("firebase-admin");
initFirebaseAdmin(admin);
const db = admin.firestore();

const snap = await db.collection("activityStandards").get();
const scores = {};
for (const doc of snap.docs) {
  const { category, activityName, mileage, hidden } = doc.data();
  if (typeof category !== "string" || typeof activityName !== "string" || typeof mileage !== "number") {
    throw new Error(`활동기준 ${doc.id}의 형식이 올바르지 않습니다.`);
  }
  // 숨긴 항목은 학생이 신청할 수 없게 색인에서 뺀다 (관리자 화면의 저장과 같은 규칙).
  if (hidden === true) continue;
  const key = `${category}|${activityName}`;
  if (key in scores && scores[key] !== mileage) throw new Error(`같은 활동에 점수가 둘입니다: ${key}`);
  scores[key] = mileage;
}
await db.doc("mileageScoreIndex/current").set({ scores, updatedAt: Date.now(), count: Object.keys(scores).length });
console.log(`색인 ${Object.keys(scores).length}건 저장`);
process.exit(0);
