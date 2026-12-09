// 활동기준(activityStandards)에서 "구분|활동명" → 점수 색인을 만들어 mileageScoreIndex/current에 저장한다.
// firestore.rules의 matchesStandardScore가 학생 신청 점수를 이 색인과 대조한다 — 기준표를 바꾼 뒤에는 꼭 다시 실행.
//   node scripts/build-mileage-score-index.mjs
import { createRequire } from "node:module";

const require = createRequire(new URL("../functions/package.json", import.meta.url));
const admin = require("firebase-admin");
admin.initializeApp({ credential: admin.credential.cert(require("../serviceAccountKey.json")) });
const db = admin.firestore();

const snap = await db.collection("activityStandards").get();
const scores = {};
for (const doc of snap.docs) {
  const { category, activityName, mileage } = doc.data();
  if (typeof category !== "string" || typeof activityName !== "string" || typeof mileage !== "number") {
    throw new Error(`활동기준 ${doc.id}의 형식이 올바르지 않습니다.`);
  }
  const key = `${category}|${activityName}`;
  if (key in scores && scores[key] !== mileage) throw new Error(`같은 활동에 점수가 둘입니다: ${key}`);
  scores[key] = mileage;
}
await db.doc("mileageScoreIndex/current").set({ scores, updatedAt: Date.now(), count: Object.keys(scores).length });
console.log(`색인 ${Object.keys(scores).length}건 저장`);
process.exit(0);
