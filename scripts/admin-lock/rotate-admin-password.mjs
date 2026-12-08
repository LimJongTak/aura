// 관리자 비밀번호를 바꾸고 기존 로그인 세션(refresh token)을 모두 무효화한다.
// 새 비밀번호는 화면에서 입력받는다(입력이 보이지 않음) — 명령줄·파일·로그에 남기지 않는다.
//
// 사용법: node scripts/admin-lock/rotate-admin-password.mjs [관리자 이메일, 기본 admin@aura.local]

import readline from "node:readline";
import { admin } from "./_admin.mjs";

const email = process.argv[2] || "admin@aura.local";

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

const user = await admin.auth().getUserByEmail(email);
const pw1 = await askHidden(`새 비밀번호 (${email}, 16자 이상): `);
const pw2 = await askHidden("한 번 더 입력: ");
if (pw1 !== pw2) {
  console.error("두 입력이 다릅니다. 변경하지 않았습니다.");
  process.exit(1);
}
if (pw1.length < 16 || pw1.length > 64) {
  console.error("16~64자로 입력해주세요. 변경하지 않았습니다.");
  process.exit(1);
}
await admin.auth().updateUser(user.uid, { password: pw1 });
await admin.auth().revokeRefreshTokens(user.uid);
console.log(`비밀번호를 바꾸고 ${email}의 기존 로그인 세션을 모두 끊었습니다.`);
process.exit(0);
