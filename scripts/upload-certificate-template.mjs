// 이수증 배경 양식(직인이 들어간 이미지)을 Storage certificateAssets/template.jpg(png)에 올린다.
// 이 저장소는 공개 GitHub 저장소라 양식 파일을 커밋하지 않는다 — Storage 규칙에 이 경로가 없어 클라이언트는
// 읽을 수 없고, Cloud Functions(Admin SDK)만 읽어 PDF를 만든다. 관리자 화면 "양식 교체"와 같은 동작이다.
//
// 사용법: node scripts/upload-certificate-template.mjs "<이미지 경로(.jpg/.png)>"

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import admin from "firebase-admin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2];
if (!file) {
  console.error('사용법: node scripts/upload-certificate-template.mjs "<이미지 경로>"');
  process.exit(1);
}
const buf = readFileSync(file);
const type = buf[0] === 0xff && buf[1] === 0xd8 ? "jpg" : buf.subarray(1, 4).toString() === "PNG" ? "png" : null;
if (!type) {
  console.error("JPG 또는 PNG 이미지만 올릴 수 있습니다.");
  process.exit(1);
}

const SERVICE_ACCOUNT_PATH =
  process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, "..", "serviceAccountKey.json");
admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(readFileSync(SERVICE_ACCOUNT_PATH, "utf-8"))),
  storageBucket: "aura-d2e32.firebasestorage.app",
});
const bucket = admin.storage().bucket();
await bucket.file(`certificateAssets/template.${type}`).save(buf, {
  contentType: type === "jpg" ? "image/jpeg" : "image/png",
  resumable: false,
});
await bucket.file(`certificateAssets/template.${type === "jpg" ? "png" : "jpg"}`).delete().catch(() => undefined);
await admin
  .firestore()
  .collection("certificateSettings")
  .doc("config")
  .set({ templateUpdatedAt: Date.now(), templateUpdatedBy: "script" }, { merge: true });
console.log(`올렸습니다: certificateAssets/template.${type} (${buf.length.toLocaleString()} bytes)`);
process.exit(0);
