// 시스템 밖에서 먼저 발급한 이수증(이수증_2026-AIBC-0001~0021_21명.pdf)을 certificates 컬렉션에 등록하고,
// 다음 번호가 2026-AIBC-0022부터 이어지도록 번호 카운터를 맞춘다 (여러 번 실행해도 안전).
//
// 번호와 학번의 짝은 원본 PDF에서 그대로 옮겼고(이름 가나다순), 나머지 값은 발급 함수(issueCertificates)와 같은
// 규칙으로 DB에서 채운 뒤 원본에 찍힌 과정명·이름과 다르면 멈춘다.
//
// 먼저 functions를 빌드해야 한다(공통 규칙을 functions/lib에서 불러온다): npm --prefix functions run build
// 사용법: node scripts/import-issued-certificates.mjs          (미리보기)
//         node scripts/import-issued-certificates.mjs --apply  (실제 반영)

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";
import admin from "firebase-admin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const core = require(path.join(__dirname, "..", "functions", "lib", "certificateCore.js"));

const APPLY = process.argv.includes("--apply");
const YEAR = 2026;
const PREFIX = "AIBC";
const ISSUE_DATE = "2026-12-02";
// [번호, 학번, 원본에 찍힌 이름, 원본에 찍힌 과정명, 원본에 찍힌 이수수준]
// 원본 PDF에는 0003·0010·0020이 고급으로 찍혔지만 신청서대로 중급이 맞다고 확인받아 중급으로 고쳐 둔다.
// 신청서(DB)와 다르면 경고만 하고 이 표의 값으로 등록한다.
const ISSUED = [
  [1, "20244380", "김민석", "피지컬AI", "중급"],
  [2, "20214244", "김성규", "코어AI", "중급"],
  [3, "20234318", "김평안", "코어AI", "중급"],
  [4, "20214269", "류지성", "코어AI", "중급"],
  [5, "20224294", "박진효", "코어AI", "중급"],
  [6, "20234321", "박환솔", "코어AI", "고급"],
  [7, "20234324", "박효림", "코어AI", "중급"],
  [8, "20234051", "방대용", "코어AI", "고급"],
  [9, "20212023", "배성찬", "코어AI", "고급"],
  [10, "20224062", "선금헌", "코어AI", "중급"],
  [11, "20234329", "안순광", "코어AI", "고급"],
  [12, "20234315", "유진희", "코어AI", "중급"],
  [13, "20214235", "이호준", "피지컬AI", "고급"],
  [14, "20224254", "장가연", "코어AI", "고급"],
  [15, "20244277", "전민혁", "코어AI", "중급"],
  [16, "20224270", "정연수", "코어AI", "중급"],
  [17, "20244418", "차호진", "코어AI", "중급"],
  [18, "20220039", "채의은", "피지컬AI", "중급"],
  [19, "20224260", "최성영", "코어AI", "중급"],
  [20, "20214229", "최준우", "피지컬AI", "중급"],
  [21, "20234334", "한영서", "코어AI", "고급"],
];

const SERVICE_ACCOUNT_PATH =
  process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, "..", "serviceAccountKey.json");
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(readFileSync(SERVICE_ACCOUNT_PATH, "utf-8"))) });
const db = admin.firestore();

// functions/src/index.ts의 certSourceKeyRef와 같은 규칙
const sourceKeyRef = (key) =>
  db.collection("certificateSourceKeys").doc(crypto.createHash("sha256").update(key).digest("hex").slice(0, 40));

const [pays, apps, trackSnap] = await Promise.all([
  db.collection("scholarshipPayments").where("type", "==", "advanced").get(),
  db.collection("advancedApplications").where("status", "==", "승인").get(),
  db.collection("advancedTracks").get(),
]);
const tracks = trackSnap.docs.map((d) => d.data());
const appByKey = new Map(apps.docs.map((d) => [`${d.data().targetSemester}|${d.data().studentId}`, d.data()]));
const payByStudent = new Map(pays.docs.map((d) => [d.data().studentId, d.data()]));

const rows = [];
const problems = [];
const warnings = [];
for (const [seq, studentId, printedName, printedCourse, printedLevel] of ISSUED) {
  const pay = payByStudent.get(studentId);
  if (!pay) {
    problems.push(`${studentId}: 중고급 이수 지급 기록이 없음`);
    continue;
  }
  const key = `${pay.semester}|${studentId}`;
  const app = appByKey.get(key);
  const track = app ? core.inferTrack(app, tracks) : null;
  const name = app?.studentName || pay.studentName;
  const course = track ? core.courseOf(track.label) : "";
  if (!app) problems.push(`${studentId}: 승인된 신청서 없음`);
  if (name !== printedName) problems.push(`${studentId}: 이름 ${name} ≠ 원본 ${printedName}`);
  if (course !== printedCourse) problems.push(`${studentId}: 과정명 ${course || "(모름)"} ≠ 원본 ${printedCourse}`);
  if (app && app.level !== printedLevel) warnings.push(`${core.formatSerial(YEAR, PREFIX, seq)} ${printedName}: 원본 ${printedLevel} / 신청서 ${app.level}`);
  const serial = core.formatSerial(YEAR, PREFIX, seq);
  rows.push({
    serial,
    key,
    doc: {
      serial,
      year: YEAR,
      prefix: PREFIX,
      seq,
      sourceKey: key,
      sourceSemester: pay.semester,
      studentId,
      name: printedName,
      department: app?.department ?? "",
      course: printedCourse,
      completionTerm: core.completionTermOf(pay.semester),
      level: printedLevel,
      issueDate: ISSUE_DATE,
      status: "발급",
      downloadBlocked: false,
      downloadCount: 0,
      countResetAt: 0,
      lastDownloadedAt: null,
      createdAt: Date.parse(`${ISSUE_DATE}T08:12:05Z`),
      createdBy: "import",
    },
  });
}

for (const r of rows) {
  const d = r.doc;
  console.log(`${d.serial}  ${d.studentId} ${d.name}  ${d.department}  ${d.course}  ${d.completionTerm}  ${d.level}`);
}
if (warnings.length) console.warn("\n이수수준이 신청서와 다른 건(원본 값으로 등록):\n- " + warnings.join("\n- "));
if (problems.length) {
  console.error("\n원본과 맞지 않는 항목이 있어 멈춥니다:\n- " + problems.join("\n- "));
  process.exit(1);
}

const counterRef = db.collection("certificateCounters").doc(`${YEAR}-${PREFIX}`);
const existing = await db.getAll(...rows.map((r) => db.collection("certificates").doc(r.serial)));
const toCreate = rows.filter((_, i) => !existing[i].exists);
const currentNext = Number((await counterRef.get()).data()?.next ?? 1);
console.log(`\n새로 등록 ${toCreate.length}건 / 이미 있음 ${rows.length - toCreate.length}건 · 번호 카운터 ${currentNext} → ${Math.max(currentNext, ISSUED.length + 1)}`);

if (!APPLY) {
  console.log("미리보기입니다. 실제로 반영하려면 --apply를 붙여 실행하세요.");
  process.exit(0);
}
const batch = db.batch();
for (const r of toCreate) {
  batch.create(db.collection("certificates").doc(r.serial), r.doc);
  batch.set(sourceKeyRef(r.key), { serial: r.serial, sourceKey: r.key });
}
if (currentNext <= ISSUED.length) batch.set(counterRef, { next: ISSUED.length + 1, updatedAt: Date.now() }, { merge: true });
await batch.commit();
console.log("반영했습니다.");
process.exit(0);
