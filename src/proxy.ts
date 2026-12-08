import { NextResponse, type NextRequest } from "next/server";

// 관리자 화면(/admin*) 앞단 확인. 실제 권한 확인은 Firestore·Storage 규칙과 Cloud Functions가 한다 —
// 여기서는 Cloudflare를 우회하는 경로로 관리자 화면이 열리는 것만 막는다.
//
// 1) App Hosting 기본 도메인(*.hosted.app)이나 Cloud Run 주소(*.run.app)로 들어오면 Cloudflare(WAF·Access)를
//    거치지 않으므로 404로 숨긴다.
// 2) CF_ACCESS_TEAM_DOMAIN·CF_ACCESS_AUD가 설정되어 있으면(= Cloudflare Access로 /admin을 보호 중) Access가 붙여주는
//    Cf-Access-Jwt-Assertion 토큰의 서명·대상·만료를 확인한다. Google 프런트엔드 IP로 SNI만 맞춰 직접 접속하면
//    Cloudflare를 건너뛸 수 있는데, 그 경우 이 토큰이 없어서 막힌다. 설정이 없으면 이 확인은 하지 않는다.
const BYPASS_HOST = /(^|\.)(hosted\.app|run\.app)$/i;
const ACCESS_TEAM_DOMAIN = process.env.CF_ACCESS_TEAM_DOMAIN?.trim(); // 예: myteam.cloudflareaccess.com
const ACCESS_AUD = process.env.CF_ACCESS_AUD?.trim();

function effectiveHost(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || request.headers.get("host") || "";
  return host.replace(/:\d+$/, "").toLowerCase();
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlJson(s: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
}

type Jwk = JsonWebKey & { kid?: string };
let jwksCache: { keys: Jwk[]; fetchedAt: number } | null = null;

async function accessKeys(force = false): Promise<Jwk[]> {
  if (!force && jwksCache && Date.now() - jwksCache.fetchedAt < 60 * 60 * 1000) return jwksCache.keys;
  const res = await fetch(`https://${ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  jwksCache = { keys, fetchedAt: Date.now() };
  return keys;
}

async function validAccessJwt(jwt: string | null): Promise<boolean> {
  if (!jwt) return false;
  const parts = jwt.split(".");
  if (parts.length !== 3) return false;
  try {
    const header = b64urlJson(parts[0]);
    const payload = b64urlJson(parts[1]);
    if (header.alg !== "RS256") return false;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(ACCESS_AUD)) return false;
    if (payload.iss !== `https://${ACCESS_TEAM_DOMAIN}`) return false;
    const now = Date.now() / 1000;
    if (typeof payload.exp !== "number" || payload.exp < now) return false;
    if (typeof payload.nbf === "number" && payload.nbf > now + 60) return false;

    let jwk = (await accessKeys()).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await accessKeys(true)).find((k) => k.kid === header.kid); // 키 교체 직후
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
  } catch {
    return false;
  }
}

function deny(status: number) {
  return new NextResponse(status === 404 ? "Not Found" : "Forbidden", {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function proxy(request: NextRequest) {
  if (BYPASS_HOST.test(effectiveHost(request))) return deny(404);
  if (ACCESS_TEAM_DOMAIN && ACCESS_AUD) {
    const ok = await validAccessJwt(request.headers.get("cf-access-jwt-assertion"));
    if (!ok) return deny(403);
  }
  return NextResponse.next();
}

export const config = {
  // 경로는 대소문자를 구분한다(/ADMIN은 원래 404). /admin, /admin/..., 끝 슬래시 변형을 모두 덮는다.
  matcher: ["/admin", "/admin/:path*"],
};
