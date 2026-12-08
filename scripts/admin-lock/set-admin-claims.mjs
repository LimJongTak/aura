// admins/{uid} 문서가 있는 계정마다 커스텀 클레임 admin: true를 심고(기존 클레임 유지), 이메일을 인증됨으로
// 표시한다(인증 앱 2단계 등록에 필요). 규칙·함수는 이 클레임이 있어야 관리자로 인정한다 —
// 규칙 배포 전에 먼저 실행해야 관리자가 잠기지 않는다. 여러 번 실행해도 결과가 같다.
//
// 사용법:
//   node scripts/admin-lock/set-admin-claims.mjs                     # 확인만
//   node scripts/admin-lock/set-admin-claims.mjs --apply             # 적용
//   node scripts/admin-lock/set-admin-claims.mjs --apply --email-for <uid>=<새 이메일>
//     관리자 계정 이메일을 실제 주소로 바꾼다(로그인 화면에서 이메일 전체를 입력해 로그인).
//   node scripts/admin-lock/set-admin-claims.mjs --apply --revoke <uid>
//     관리자 권한 회수: 클레임 제거 + admins 문서 삭제 + 세션 무효화.
//   node scripts/admin-lock/set-admin-claims.mjs --apply --super <uid>
//     최고 관리자로 지정: superAdmin 클레임 + admins 문서 role "super". 최고 관리자는 화면(/admin/accounts)에서
//     담당자 계정과 허용 IP를 관리한다. 담당자 계정은 화면에서 발급하므로 이 스크립트가 필요 없다.
//     (지정을 풀려면 --unsuper <uid>)

import { admin, adminUids } from "./_admin.mjs";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const emailFor = new Map();
const revoke = [];
const superUids = new Set();
const unsuperUids = new Set();
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--email-for") {
    const [uid, email] = String(args[++i] ?? "").split("=");
    if (!uid || !email?.includes("@")) throw new Error("--email-for <uid>=<email> 형식이어야 합니다.");
    emailFor.set(uid, email.trim().toLowerCase());
  } else if (args[i] === "--revoke") {
    revoke.push(String(args[++i] ?? ""));
  } else if (args[i] === "--super") {
    superUids.add(String(args[++i] ?? ""));
  } else if (args[i] === "--unsuper") {
    unsuperUids.add(String(args[++i] ?? ""));
  }
}

for (const uid of revoke) {
  const user = await admin.auth().getUser(uid);
  const rest = { ...(user.customClaims ?? {}) };
  delete rest.admin;
  console.log(`[회수] ${user.email}`);
  if (APPLY) {
    await admin.auth().setCustomUserClaims(uid, rest);
    await admin.firestore().collection("admins").doc(uid).delete();
    await admin.auth().revokeRefreshTokens(uid);
  }
}

for (const uid of await adminUids()) {
  if (revoke.includes(uid)) continue;
  const user = await admin.auth().getUser(uid);
  const newEmail = emailFor.get(uid);
  const role = (await admin.firestore().collection("admins").doc(uid).get()).data()?.role ?? "staff";
  console.log(
    `[관리자] ${user.email}${newEmail ? ` → ${newEmail}` : ""} | role ${role} | ` +
      `현재 클레임 ${JSON.stringify(user.customClaims ?? {})} | 2단계 등록 ${user.multiFactor?.enrolledFactors?.length ?? 0}개`
  );
  if (!APPLY) continue;
  const claims = { ...(user.customClaims ?? {}), admin: true };
  const docUpdate = {};
  if (superUids.has(uid)) {
    claims.superAdmin = true;
    docUpdate.role = "super";
  } else if (unsuperUids.has(uid)) {
    delete claims.superAdmin;
    docUpdate.role = "staff";
  }
  if (newEmail) docUpdate.email = newEmail;
  await admin.auth().setCustomUserClaims(uid, claims);
  await admin.auth().updateUser(uid, { emailVerified: true, ...(newEmail ? { email: newEmail } : {}) });
  if (Object.keys(docUpdate).length) await admin.firestore().collection("admins").doc(uid).set(docUpdate, { merge: true });
}

console.log(APPLY ? "적용했습니다. 관리자는 다시 로그인해야 새 클레임이 토큰에 반영됩니다." : "확인만 했습니다. 적용하려면 --apply");
process.exit(0);
