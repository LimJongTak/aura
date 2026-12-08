// 관리자 로그인 허용 IP 목록(securityConfig/adminAccess.allowedIps)을 설정한다. beforeAdminSignIn 차단 함수가
// 관리자 로그인 때마다 이 목록과 Google이 확인한 실제 접속 IP를 비교한다. 목록이 비면 관리자 로그인은 모두 막힌다.
// 항목: IPv4(1.2.3.4), IPv4 CIDR(1.2.3.0/24), IPv6(정확히 일치).
//
// 사용법:
//   node scripts/admin-lock/configure-admin-access.mjs                       # 현재 목록 + 최근 관리자 로그인 기록 보기
//   node scripts/admin-lock/configure-admin-access.mjs --set 211.227.152.209 1.2.3.0/24   # 목록 교체

import { admin } from "./_admin.mjs";

const db = admin.firestore();
const ref = db.collection("securityConfig").doc("adminAccess");
const args = process.argv.slice(2);

if (args[0] === "--set") {
  const ips = args.slice(1).map((s) => s.trim()).filter(Boolean);
  const valid = /^(\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?|[0-9a-fA-F:]+)$/;
  const bad = ips.filter((ip) => !valid.test(ip));
  if (ips.length === 0 || bad.length) {
    console.error(`허용 IP를 하나 이상, 올바른 형식으로 주세요. 잘못된 값: ${bad.join(", ") || "(없음)"}`);
    process.exit(1);
  }
  await ref.set({ allowedIps: ips, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  console.log("허용 IP를 저장했습니다:", ips.join(", "));
}

const snap = await ref.get();
console.log("현재 허용 IP:", snap.exists ? snap.data().allowedIps : "(설정 없음 — 관리자 로그인 전부 차단)");
const logs = await db.collection("adminSignInLogs").orderBy("at", "desc").limit(10).get();
for (const d of logs.docs) {
  const l = d.data();
  console.log(`  ${l.at?.toDate?.().toISOString() ?? "?"} ${l.allowed ? "허용" : "차단"} ${l.ip} ${l.email}`);
}
process.exit(0);
