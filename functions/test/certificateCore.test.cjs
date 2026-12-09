// npm run build 후 실행: node --test test/
const test = require("node:test");
const assert = require("node:assert/strict");
const c = require("../lib/certificateCore.js");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

test("completionTermOf converts 학년도 semester names", () => {
  assert.equal(c.completionTermOf("2026학년도 제1학기"), "2026년 1학기");
  assert.equal(c.completionTermOf("2026학년도 2학기"), "2026년 2학기");
  assert.equal(c.completionTermOf("2026학년도 여름 학기"), "2026학년도 여름 학기");
});

test("courseOf strips spaces from track labels", () => {
  assert.equal(c.courseOf("피지컬 AI"), "피지컬AI");
  assert.equal(c.courseOf("코어 AI"), "코어AI");
});

test("formatSerial and bundleFileName match the issued originals", () => {
  assert.equal(c.formatSerial(2026, "AIBC", 1), "2026-AIBC-0001");
  const serials = Array.from({ length: 21 }, (_, i) => c.formatSerial(2026, "AIBC", i + 1));
  assert.equal(c.bundleFileName(serials), "이수증_2026-AIBC-0001~0021_21명.pdf");
  assert.equal(c.bundleFileName(["2026-AIBC-0022"]), "이수증_2026-AIBC-0022.pdf");
});

test("formatIssueDate keeps the original spacing and zero-padded day", () => {
  assert.equal(c.formatIssueDate("2026-12-02"), "2026년  12월  02일");
  assert.equal(c.formatIssueDate("2027-03-15"), "2027년  03월  15일");
});

test("normalizeBirthDate accepts common formats and rejects impossible dates", () => {
  assert.equal(c.normalizeBirthDate("030415"), "030415");
  assert.equal(c.normalizeBirthDate("2003-04-15"), "030415");
  assert.equal(c.normalizeBirthDate("2003.4.15".replace(/\.(\d)\./, ".0$1.")), "030415");
  assert.equal(c.normalizeBirthDate("19990101"), "990101");
  assert.equal(c.normalizeBirthDate("030230"), null);
  assert.equal(c.normalizeBirthDate("0304"), null);
  assert.equal(c.normalizeBirthDate(30415), null);
});

test("birthDateHmac is keyed and bound to the student", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const other = Buffer.alloc(32, 8).toString("base64");
  const h = c.birthDateHmac(key, "20244380", "030415");
  assert.ok(c.hexEqual(h, c.birthDateHmac(key, "20244380", "030415")));
  assert.ok(!c.hexEqual(h, c.birthDateHmac(key, "20234334", "030415")));
  assert.ok(!c.hexEqual(h, c.birthDateHmac(other, "20244380", "030415")));
});

test("normalizeSettings never leaves zero verification methods", () => {
  const s = c.normalizeSettings({ verification: { password: false } });
  assert.equal(s.verification.password, true);
  assert.equal(s.downloadEnabled, false);
  const t = c.normalizeSettings({ downloadEnabled: true, verification: { password: false, birthDate: true }, limit: { count: 2, period: "week" } });
  assert.deepEqual(t.verification, { password: false, emailCode: false, phoneLast4: false, birthDate: true });
  assert.deepEqual(t.limit, { count: 2, period: "week" });
  assert.equal(c.normalizeSettings({ limit: { count: 0, period: "year" } }).limit.count, 3);
  assert.equal(c.normalizeSettings({ serialPrefix: "aibc!" }).serialPrefix, "AIBC");
});

test("remainingDownloads uses a rolling window and the admin reset time", () => {
  const now = 100 * DAY;
  const day = c.normalizeSettings({ limit: { count: 2, period: "day" } });
  assert.deepEqual(c.remainingDownloads(day, [], 0, now), { remaining: 2, nextAvailableAt: null });
  // one download 25h ago no longer counts
  assert.equal(c.remainingDownloads(day, [now - 25 * HOUR, now - HOUR], 0, now).remaining, 1);
  const used = c.remainingDownloads(day, [now - 3 * HOUR, now - HOUR], 0, now);
  assert.equal(used.remaining, 0);
  assert.equal(used.nextAvailableAt, now - 3 * HOUR + DAY);
  // admin reset after both downloads restores the quota
  assert.equal(c.remainingDownloads(day, [now - 3 * HOUR, now - HOUR], now - 30 * 60 * 1000, now).remaining, 2);
  const total = c.normalizeSettings({ limit: { count: 1, period: "total" } });
  assert.deepEqual(c.remainingDownloads(total, [1], 0, now), { remaining: 0, nextAvailableAt: null });
  const none = c.normalizeSettings({ limit: { count: 1, period: "none" } });
  assert.deepEqual(c.remainingDownloads(none, [1, 2, 3], 0, now), { remaining: null, nextAvailableAt: null });
});

test("inferTrack picks the track by subjects, then by department", () => {
  const tracks = [
    { label: "코어 AI", eligibleDepartment: "인공지능공학전공", subjectsByLevel: { 중급: ["인공지능", "머신러닝"] } },
    { label: "피지컬 AI", eligibleDepartment: "전자공학전공", subjectsByLevel: { 중급: ["기초인공지능", "데이터구조및알고리즘"] } },
  ];
  const app = (department, subjects) => ({ level: "중급", department, subjects: subjects.map((subjectName) => ({ subjectName })) });
  assert.equal(c.inferTrack(app("인공지능공학전공", ["인공지능", "머신러닝"]), tracks).label, "코어 AI");
  assert.equal(c.inferTrack(app("전자공학전공", ["모름"]), tracks).label, "피지컬 AI");
  assert.equal(c.inferTrack(app("기계공학전공", ["모름"]), tracks), null);
});

test("compareKoreanNames orders like the issued 0001~0021 batch", () => {
  const names = ["한영서", "김성규", "김민석", "박환솔", "박진효"].map((name, i) => ({ name, studentId: String(i) }));
  assert.deepEqual(names.sort(c.compareKoreanNames).map((n) => n.name), ["김민석", "김성규", "박진효", "박환솔", "한영서"]);
});

test("todayKst and isIsoDate", () => {
  assert.equal(c.todayKst(Date.UTC(2026, 11, 8, 16, 0)), "2026-12-09");
  assert.ok(c.isIsoDate("2026-12-02"));
  assert.ok(!c.isIsoDate("2026-02-30"));
  assert.ok(!c.isIsoDate("2026/12/02"));
});

test("businessYearOf: March–February business year", () => {
  assert.equal(c.businessYearOf("2026-03-01"), 2026);
  assert.equal(c.businessYearOf("2026-12-02"), 2026);
  assert.equal(c.businessYearOf("2027-01-10"), 2026);
  assert.equal(c.businessYearOf("2027-02-28"), 2026);
  assert.equal(c.businessYearOf("2027-03-01"), 2027);
  assert.equal(c.businessYearOf("2026-02-28"), 2025);
});
