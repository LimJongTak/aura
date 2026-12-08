// 프로젝트에서 인증 앱(TOTP) 2단계 인증을 켠다. Identity Platform으로 업그레이드된 프로젝트에서만 된다
// (콘솔 Authentication > 설정 > "Identity Platform으로 업그레이드"). 켜도 등록한 계정만 2단계를 요구하므로
// 학생 로그인에는 영향이 없다. 비밀번호 정책 등 다른 설정은 건드리지 않는다.
//
// 사용법: node scripts/admin-lock/enable-totp-mfa.mjs [--apply]

import { admin } from "./_admin.mjs";

const manager = admin.auth().projectConfigManager();
const before = await manager.getProjectConfig();
console.log("현재 2단계 설정:", JSON.stringify(before.multiFactorConfig ?? null));
if (process.argv.includes("--apply")) {
  await manager.updateProjectConfig({
    multiFactorConfig: {
      state: "ENABLED",
      providerConfigs: [{ state: "ENABLED", totpProviderConfig: { adjacentIntervals: 5 } }],
    },
  });
  const after = await manager.getProjectConfig();
  console.log("변경 후:", JSON.stringify(after.multiFactorConfig ?? null));
}
process.exit(0);
