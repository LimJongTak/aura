// aura.scnuai.com 관리자 경로(/admin*)를 Cloudflare에서 잠그는 재실행 가능한 스크립트.
// 토큰은 환경변수 CLOUDFLARE_API_TOKEN에서만 읽고 출력하거나 저장하지 않는다.
//
// 필요한 API 토큰 권한(scnuai.com 영역 + 해당 계정):
//   Zone:Zone:Read, Zone:DNS:Edit, Zone:Zone WAF:Edit, Zone:Config Rules:Edit,
//   Account:Account Filter Lists:Edit, Account:Access: Apps and Policies:Edit,
//   Account:Access: Organizations, Identity Providers, and Groups:Edit
//
// 사용법:
//   node scripts/admin-lock/cloudflare.mjs status
//   node scripts/admin-lock/cloudflare.mjs apply --ips 211.227.152.209[,..] [--email a@b.c[,..]] [--proxy]
//     - IP 목록 aura_admin_allow 생성/갱신
//     - WAF 커스텀 규칙: 허용 IP가 아니면 /admin* 차단(대소문자 무시, URL 정규화는 Cloudflare 기본값)
//     - Rate limiting: /admin/login 과다 요청 차단(무료 요금제 한도 10초 기준)
//     - 영역 SSL 모드가 Full 이상인지 확인(바꾸지 않음)
//     - --email 주면 Cloudflare Access(이메일 OTP) 앱으로 /admin 보호
//     - --proxy 주면 DNS 레코드를 프록시(주황 구름)로 전환 — 이걸 켜야 위 규칙이 실제로 적용된다
//   node scripts/admin-lock/cloudflare.mjs rollback   # 이 스크립트가 만든 규칙 제거 + 프록시 끔(DNS only)
//
// 등록된 기기(클라이언트 인증서, mTLS) — WAF 규칙은 "허용 IP 또는 유효한 기기 인증서"면 /admin*을 통과시킨다.
// 필요한 토큰 권한: Zone:Zone:Read, Zone:SSL and Certificates:Edit, Zone:Zone WAF:Edit
//   node scripts/admin-lock/cloudflare.mjs mtls                     # aura.scnuai.com에 mTLS 켜기 + WAF 규칙 갱신
//   node scripts/admin-lock/cloudflare.mjs cert-new <기기이름> <폴더>  # 인증서 발급 + <폴더>/<기기이름>.p12 생성
//   node scripts/admin-lock/cloudflare.mjs cert-list
//   node scripts/admin-lock/cloudflare.mjs cert-revoke <인증서ID>     # 분실 기기 차단
//   ※ 영역 설정에서 HTTP/3(QUIC)은 꺼 둬야 한다 — 크롬이 HTTP/3로 붙으면 기기 인증서를 보내지 않아 막힌다.

const ZONE_NAME = "scnuai.com";
const HOST = "aura.scnuai.com";
const LIST_NAME = "aura_admin_allow";
const REF_WAF = "aura_admin_lock";
const REF_RL = "aura_admin_login_rl";
const REF_SSL = "aura_ssl_strict";
const ACCESS_APP_NAME = "AURA admin";

const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) {
  console.error("CLOUDFLARE_API_TOKEN 환경변수가 없습니다.");
  process.exit(1);
}

async function cf(method, path, body) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.success) {
    const err = new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json.errors ?? json)}`);
    err.status = res.status;
    throw err;
  }
  return json.result;
}

async function zoneInfo() {
  const zones = await cf("GET", `/zones?name=${ZONE_NAME}`);
  if (!zones.length) throw new Error(`영역 ${ZONE_NAME}을 찾을 수 없습니다(토큰 권한 확인).`);
  return { zoneId: zones[0].id, accountId: zones[0].account.id, plan: zones[0].plan?.name };
}

async function entrypoint(zoneId, phase) {
  try {
    return await cf("GET", `/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`);
  } catch (e) {
    if (e.status === 404) return { rules: [] };
    throw e;
  }
}

/** 단계(phase) 진입 규칙 세트에서 ref가 같은 규칙만 교체(또는 제거)하고 나머지 기존 규칙은 그대로 둔다. */
async function upsertRule(zoneId, phase, ref, rule) {
  const current = await entrypoint(zoneId, phase);
  const keep = (current.rules ?? [])
    .filter((r) => r.ref !== ref)
    .map(({ id, ref: r, expression, action, action_parameters, description, enabled, ratelimit }) => ({
      id, ref: r, expression, action, action_parameters, description, enabled, ratelimit,
    }));
  const rules = rule ? [...keep, { ref, ...rule }] : keep;
  await cf("PUT", `/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`, { rules });
}

async function dnsRecords(zoneId) {
  return cf("GET", `/zones/${zoneId}/dns_records?name=${HOST}`);
}

async function status() {
  const { zoneId, accountId, plan } = await zoneInfo();
  console.log(`영역 ${ZONE_NAME} (요금제: ${plan})`);
  for (const r of await dnsRecords(zoneId)) {
    console.log(`  DNS ${r.type} ${r.name} → ${r.content} ${r.proxiable ? (r.proxied ? "[프록시 켜짐]" : "[DNS only]") : ""}`);
  }
  const ssl = await cf("GET", `/zones/${zoneId}/settings/ssl`);
  console.log(`  영역 SSL 모드: ${ssl.value}`);
  for (const phase of ["http_request_firewall_custom", "http_ratelimit", "http_config_settings"]) {
    const ep = await entrypoint(zoneId, phase);
    console.log(`  [${phase}] 규칙 ${ep.rules?.length ?? 0}개`);
    for (const r of ep.rules ?? []) console.log(`    - ${r.ref ?? r.id} ${r.action} ${r.enabled ? "" : "(꺼짐)"} :: ${r.expression}`);
  }
  try {
    const lists = await cf("GET", `/accounts/${accountId}/rules/lists`);
    console.log(`  IP 목록: ${lists.map((l) => `${l.name}(${l.num_items})`).join(", ") || "(없음)"}`);
  } catch (e) {
    console.log(`  IP 목록 조회 불가: ${e.message}`);
  }
  try {
    const apps = await cf("GET", `/accounts/${accountId}/access/apps`);
    console.log(`  Access 앱: ${apps.map((a) => `${a.name}(${a.domain})`).join(", ") || "(없음)"}`);
  } catch (e) {
    console.log(`  Access 조회 불가: ${e.message}`);
  }
}

async function ensureIpList(accountId, ips) {
  const lists = await cf("GET", `/accounts/${accountId}/rules/lists`);
  let list = lists.find((l) => l.name === LIST_NAME);
  if (!list) {
    list = await cf("POST", `/accounts/${accountId}/rules/lists`, {
      name: LIST_NAME, kind: "ip", description: "AURA 관리자 허용 IP (scripts/admin-lock)",
    });
  }
  // PUT은 목록 전체를 교체한다(비동기 작업).
  await cf("PUT", `/accounts/${accountId}/rules/lists/${list.id}/items`, ips.map((ip) => ({ ip })));
  console.log(`IP 목록 ${LIST_NAME} = ${ips.join(", ")}`);
}

async function ensureAccess(accountId, emails) {
  const idps = await cf("GET", `/accounts/${accountId}/access/identity_providers`);
  let otp = idps.find((p) => p.type === "onetimepin");
  if (!otp) otp = await cf("POST", `/accounts/${accountId}/access/identity_providers`, { name: "Email OTP", type: "onetimepin", config: {} });
  const apps = await cf("GET", `/accounts/${accountId}/access/apps`);
  const body = {
    name: ACCESS_APP_NAME,
    type: "self_hosted",
    domain: `${HOST}/admin`,
    self_hosted_domains: [`${HOST}/admin`],
    session_duration: "12h",
    allowed_idps: [otp.id],
    auto_redirect_to_identity: true,
    app_launcher_visible: false,
    policies: [
      {
        name: "AURA admins",
        decision: "allow",
        include: emails.map((email) => ({ email: { email } })),
        precedence: 1,
      },
    ],
  };
  const existing = apps.find((a) => a.name === ACCESS_APP_NAME);
  const app = existing
    ? await cf("PUT", `/accounts/${accountId}/access/apps/${existing.id}`, body)
    : await cf("POST", `/accounts/${accountId}/access/apps`, body);
  const org = await cf("GET", `/accounts/${accountId}/access/organizations`);
  console.log(`Access 앱 ${ACCESS_APP_NAME}: ${HOST}/admin, 허용 ${emails.join(", ")}`);
  console.log(`  앱 코드 검증용 값 → CF_ACCESS_TEAM_DOMAIN=${org.auth_domain}  CF_ACCESS_AUD=${app.aud}`);
}

async function setProxy(zoneId, proxied) {
  for (const r of await dnsRecords(zoneId)) {
    if (!r.proxiable || r.proxied === proxied) continue;
    await cf("PATCH", `/zones/${zoneId}/dns_records/${r.id}`, { proxied });
    console.log(`DNS ${r.type} ${r.name} → ${proxied ? "프록시 켬" : "DNS only"}`);
  }
}

/** 허용 IP도 아니고 유효한(취소되지 않은) 기기 인증서도 없으면 /admin* 차단. 인증서 검사는 해당 호스트에 mTLS가
 *  켜져 있어야 값이 채워진다(꺼져 있으면 cert_verified는 항상 false라 IP 규칙만 남는다). */
async function upsertAdminWaf(zoneId) {
  const adminPath = `(http.host eq "${HOST}" and (lower(http.request.uri.path) eq "/admin" or starts_with(lower(http.request.uri.path), "/admin/")))`;
  const trustedDevice = "(cf.tls_client_auth.cert_verified and not cf.tls_client_auth.cert_revoked)";
  await upsertRule(zoneId, "http_request_firewall_custom", REF_WAF, {
    description: "AURA: 허용 IP·등록 기기 외 관리자 경로 차단",
    expression: `${adminPath} and not (ip.src in $${LIST_NAME} or ${trustedDevice})`,
    action: "block",
    enabled: true,
  });
  console.log("WAF 규칙 적용: 허용 IP 또는 등록 기기 인증서가 아니면 /admin* 차단");
}

async function enableMtls(zoneId) {
  const current = await cf("GET", `/zones/${zoneId}/certificate_authorities/hostname_associations`);
  const hostnames = [...new Set([...(current.hostnames ?? []), HOST])];
  await cf("PUT", `/zones/${zoneId}/certificate_authorities/hostname_associations`, { hostnames });
  console.log(`mTLS(클라이언트 인증서 요청) 켜짐: ${hostnames.join(", ")}`);
}

const OPENSSL = process.env.OPENSSL ?? "openssl";

async function certNew(zoneId, label, dir) {
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(label ?? "")) throw new Error("기기 이름은 영문·숫자·._- 1~40자");
  if (!dir) throw new Error("저장 폴더가 필요합니다(저장소 밖 경로 권장).");
  const { mkdirSync, readFileSync, writeFileSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { execFileSync } = await import("node:child_process");
  mkdirSync(dir, { recursive: true });
  const key = join(dir, `${label}.key`);
  const csr = join(dir, `${label}.csr`);
  const crt = join(dir, `${label}.crt`);
  if (existsSync(key)) throw new Error(`${key}가 이미 있습니다.`);
  execFileSync(OPENSSL, ["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes",
    "-keyout", key, "-out", csr, "-subj", `/CN=aura-admin-${label}/O=AURA`], { stdio: ["ignore", "ignore", "inherit"] });
  const res = await cf("POST", `/zones/${zoneId}/client_certificates`, {
    csr: readFileSync(csr, "utf8"),
    validity_days: 730,
  });
  writeFileSync(crt, res.certificate);
  console.log(`인증서 발급: id=${res.id}  만료=${res.expires_on}`);

  // 기기에 설치할 .p12(개인키+인증서, 비밀번호로 잠금). 안드로이드·iOS가 OpenSSL 3 기본 암호화(AES/PBKDF2)를
  // 못 읽는 경우가 있어 호환 방식(3DES·SHA1 MAC)으로 만든다. 비밀번호는 환경변수 P12PW가 있으면 쓰고, 없으면
  // openssl이 직접 묻는다(화면에 안 보임). 만든 뒤 개인키·CSR 파일은 지운다(.p12 안에 들어 있음).
  const p12 = join(dir, `${label}.p12`);
  const passArgs = process.env.P12PW ? ["-passout", "env:P12PW"] : [];
  try {
    execFileSync(OPENSSL, ["pkcs12", "-export", "-keypbe", "PBE-SHA1-3DES", "-certpbe", "PBE-SHA1-3DES", "-macalg", "sha1",
      "-inkey", key, "-in", crt, "-out", p12, "-name", "AURA 관리자", ...passArgs], { stdio: "inherit" });
  } catch {
    console.log(`.p12 만들기 실패 — 인증서는 발급됐습니다. 다시 하려면 README의 수동 명령을 쓰세요(개인키 ${key}).`);
    return;
  }
  const { unlinkSync } = await import("node:fs");
  unlinkSync(key);
  unlinkSync(csr);
  console.log(`기기 설치 파일: ${p12}  (이 파일만 기기로 옮기고, 설치 후 지우세요)`);
}

function argList(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? [] : String(process.argv[i + 1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

const cmd = process.argv[2];
if (cmd === "status") {
  await status();
} else if (cmd === "apply") {
  const ips = argList("--ips");
  const emails = argList("--email");
  if (!ips.length) throw new Error("--ips 가 필요합니다.");
  const { zoneId, accountId } = await zoneInfo();
  await ensureIpList(accountId, ips);
  await upsertAdminWaf(zoneId);
  try {
    await upsertRule(zoneId, "http_ratelimit", REF_RL, {
      description: "AURA: 관리자 로그인 페이지 과다 요청 차단",
      expression: `(http.host eq "${HOST}" and starts_with(lower(http.request.uri.path), "/admin/login"))`,
      action: "block",
      enabled: true,
      ratelimit: { characteristics: ["ip.src", "cf.colo.id"], period: 10, requests_per_period: 20, mitigation_timeout: 10 },
    });
    console.log("Rate limiting 적용: /admin/login IP당 10초 20회");
  } catch (e) {
    console.log(`Rate limiting 적용 실패(요금제 한도일 수 있음): ${e.message}`);
  }
  // SSL은 영역 기본값 Full을 그대로 쓴다. Full(strict)로 두면 App Hosting 인증서 자동 갱신이 프록시 뒤에서 실패했을
  // 때 사이트 전체가 526 오류로 내려가므로, 원본 연결은 암호화하되 인증서 만료로 서비스가 멈추지는 않게 한다.
  const ssl = await cf("GET", `/zones/${zoneId}/settings/ssl`);
  if (ssl.value !== "full" && ssl.value !== "strict") {
    throw new Error(`영역 SSL 모드가 ${ssl.value}입니다. App Hosting은 http를 https로 돌려보내므로 Full 이상이어야 합니다.`);
  }
  if (emails.length) await ensureAccess(accountId, emails);
  if (process.argv.includes("--proxy")) await setProxy(zoneId, true);
  else console.log("※ DNS가 프록시 꺼짐이면 위 규칙은 적용되지 않습니다(--proxy로 켬).");
} else if (cmd === "rollback") {
  const { zoneId, accountId } = await zoneInfo();
  await setProxy(zoneId, false);
  for (const [phase, ref] of [["http_request_firewall_custom", REF_WAF], ["http_ratelimit", REF_RL], ["http_config_settings", REF_SSL]]) {
    await upsertRule(zoneId, phase, ref, null);
  }
  const apps = await cf("GET", `/accounts/${accountId}/access/apps`);
  for (const a of apps.filter((x) => x.name === ACCESS_APP_NAME)) await cf("DELETE", `/accounts/${accountId}/access/apps/${a.id}`);
  console.log("롤백 완료: 프록시 끔, 이 스크립트가 만든 규칙·Access 앱 제거(IP 목록은 남김)");
} else if (cmd === "mtls") {
  const { zoneId } = await zoneInfo();
  await enableMtls(zoneId);
  await upsertAdminWaf(zoneId);
} else if (cmd === "cert-new") {
  const { zoneId } = await zoneInfo();
  await certNew(zoneId, process.argv[3], process.argv[4]);
} else if (cmd === "cert-list") {
  const { zoneId } = await zoneInfo();
  const certs = await cf("GET", `/zones/${zoneId}/client_certificates?per_page=50`);
  for (const c of certs) console.log(`${c.id}  ${c.status}  ${c.certificate_authority?.name ?? ""}  CN=${c.common_name ?? "?"}  만료 ${c.expires_on}`);
  if (!certs.length) console.log("(발급된 기기 인증서 없음)");
} else if (cmd === "cert-revoke") {
  const { zoneId } = await zoneInfo();
  const id = process.argv[3];
  if (!id) throw new Error("인증서 ID가 필요합니다(cert-list로 확인).");
  const r = await cf("DELETE", `/zones/${zoneId}/client_certificates/${id}`);
  console.log(`인증서 ${id} → ${r.status}`);
} else {
  console.log("사용법: status | apply --ips ... [--email ...] [--proxy] | rollback | mtls | cert-new <이름> <폴더> | cert-list | cert-revoke <ID>");
}
