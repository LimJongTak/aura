"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  multiFactor,
  signOut,
  TotpMultiFactorGenerator,
  type TotpSecret,
  type User,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { auth } from "@/lib/firebase/client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

/** 관리자 2단계 인증(인증 앱 OTP) 최초 등록 화면. 등록 전에는 규칙·함수가 관리자 권한을 인정하지 않으므로
 *  관리자 화면 대신 이 화면만 보인다. QR 코드는 브라우저 안에서 직접 그려서(qrcode 라이브러리) 비밀 키가 외부
 *  QR 서비스로 나가지 않게 한다. QR을 못 쓰면 "설정 키 입력"이나 휴대폰의 otpauth 링크로도 등록할 수 있다. */
export function TotpEnrollment({ user }: { user: User }) {
  const router = useRouter();
  const [secret, setSecret] = useState<TotpSecret | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function relogin() {
    await signOut(auth);
    router.push("/admin/login");
  }

  async function start() {
    setError(null);
    setLoading(true);
    try {
      const session = await multiFactor(user).getSession();
      const next = await TotpMultiFactorGenerator.generateSecret(session);
      setSecret(next);
      try {
        const QRCode = await import("qrcode");
        setQrDataUrl(
          await QRCode.toDataURL(otpauthUrl(next), { width: 220, margin: 1, errorCorrectionLevel: "M" })
        );
      } catch {
        setQrDataUrl(null); // QR을 못 그려도 설정 키로 등록할 수 있다.
      }
    } catch (e) {
      if (e instanceof FirebaseError && e.code === "auth/requires-recent-login") {
        setError("보안을 위해 방금 로그인한 상태에서만 등록할 수 있습니다. 다시 로그인한 뒤 바로 등록해주세요.");
      } else if (e instanceof FirebaseError && e.code === "auth/unverified-email") {
        setError("관리자 계정 이메일 인증이 필요합니다. 시스템 담당자에게 문의해주세요.");
      } else {
        setError("등록을 시작하지 못했습니다. 잠시 후 다시 시도해주세요.");
      }
    } finally {
      setLoading(false);
    }
  }

  function otpauthUrl(s: TotpSecret) {
    return s.generateQrCodeUrl(user.email ?? "admin", "AURA 관리자");
  }

  async function finish(e: React.FormEvent) {
    e.preventDefault();
    if (!secret) return;
    setError(null);
    setLoading(true);
    try {
      await multiFactor(user).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code.trim()), "인증 앱");
      // 등록 직후 세션에는 2단계 인증 기록이 없어 규칙이 관리자로 인정하지 않는다 — OTP로 다시 로그인시킨다.
      await relogin();
    } catch {
      setError("인증번호가 맞지 않습니다. 인증 앱에 표시된 6자리 숫자를 다시 입력해주세요.");
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <h1 className="text-xl font-extrabold text-foreground">2단계 인증 등록</h1>
      <p className="mt-1.5 text-sm text-muted">
        관리자 계정은 비밀번호와 함께 인증 앱(Google Authenticator, Microsoft Authenticator 등)의 6자리 번호로
        로그인해야 합니다. 처음 한 번만 등록하면 됩니다.
      </p>
      <Card className="mt-6">
        {!secret ? (
          <div className="flex flex-col gap-4">
            <Button onClick={start} loading={loading}>
              등록 시작
            </Button>
            <Button variant="outline" onClick={relogin}>
              다시 로그인
            </Button>
          </div>
        ) : (
          <form onSubmit={finish} className="flex flex-col gap-4">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground">
              <li>
                휴대폰 인증 앱에서 계정 추가 → &quot;QR 코드 스캔&quot;으로 아래 코드를 찍습니다.
                {qrDataUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- 브라우저에서 만든 data URL이라 next/image 최적화 대상이 아니다.
                  <img
                    src={qrDataUrl}
                    alt="인증 앱 등록용 QR 코드"
                    width={220}
                    height={220}
                    className="mt-2 rounded-lg border border-border bg-white p-2"
                  />
                )}
              </li>
              <li>
                스캔이 안 되면 &quot;설정 키 입력&quot;을 골라 계정 이름은 자유롭게(예: AURA 관리자), 키는 아래 값을
                입력하고 &quot;시간 기준&quot;으로 둡니다.
                <code className="mt-1 block break-all rounded-lg bg-surface px-3 py-2 font-mono text-sm">
                  {secret.secretKey}
                </code>
                <a href={otpauthUrl(secret)} className="mt-1 inline-block text-xs font-semibold text-primary underline">
                  이 휴대폰의 인증 앱으로 바로 열기
                </a>
              </li>
              <li>인증 앱에 표시된 6자리 번호를 입력합니다.</li>
            </ol>
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="6자리 번호"
            />
            <Button type="submit" loading={loading} disabled={code.length !== 6}>
              등록 완료
            </Button>
          </form>
        )}
        {error && <p className="mt-4 text-sm font-medium text-danger">{error}</p>}
      </Card>
    </div>
  );
}
