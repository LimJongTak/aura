// 관리자 비밀번호를 바꾸고 기존 로그인 세션(refresh token)을 모두 무효화한다.
//
// 사용법:
//   node scripts/admin-lock/rotate-admin-password.mjs <관리자 이메일>
//     새 비밀번호를 화면에서 입력받는다(입력이 보이지 않음) — 명령줄·파일·로그에 남기지 않는다.
//   node scripts/admin-lock/rotate-admin-password.mjs <관리자 이메일> --random-and-reset
//     아무도 모르는 무작위 비밀번호로 바꿔 기존 비밀번호를 즉시 무효화하고(값은 출력하지 않음),
//     그 이메일로 Firebase 비밀번호 재설정 메일을 보낸다 — 관리자가 메일 링크에서 새 비밀번호를 직접 정한다.

import crypto from "node:crypto";
import readline from "node:readline";
import { admin } from "./_admin.mjs";

const email = process.argv[2];
const RANDOM_AND_RESET = process.argv.includes("--random-and-reset");
if (!email || !email.includes("@")) {
  console.error("관리자 이메일을 첫 인자로 주세요.");
  process.exit(1);
}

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

/** 클라이언트용 Identity Toolkit API로 재설정 메일을 보낸다(Admin SDK의 generatePasswordResetLink는 링크만 만들고 메일은 보내지 않는다). */
async function sendResetEmail(to) {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyDWIG2YnwZIOkLe15gFQt-L7KhHJTBxGRg";
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestType: "PASSWORD_RESET", email: to }),
  });
  if (!res.ok) throw new Error(`재설정 메일 발송 실패: ${res.status} ${await res.text()}`);
}

const user = await admin.auth().getUserByEmail(email);
let password;
if (RANDOM_AND_RESET) {
  password = crypto.randomBytes(32).toString("base64url"); // 43자, 어디에도 출력·저장하지 않는다
} else {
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
  password = pw1;
}
await admin.auth().updateUser(user.uid, { password });
await admin.auth().revokeRefreshTokens(user.uid);
console.log(`${email}: 비밀번호를 바꾸고 기존 로그인 세션을 모두 끊었습니다.`);
if (RANDOM_AND_RESET) {
  await sendResetEmail(email);
  console.log(`${email}로 비밀번호 재설정 메일을 보냈습니다. 메일 링크에서 새 비밀번호를 정해주세요.`);
}
process.exit(0);
