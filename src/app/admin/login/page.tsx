"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  getMultiFactorResolver,
  signInWithEmailAndPassword,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorResolver,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { auth } from "@/lib/firebase/client";
import { toAdminEmail } from "@/lib/auth/adminId";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

/** 허용 IP 밖에서의 관리자 로그인은 차단 함수(beforeAdminSignIn)가 거부한다 — 클라이언트에는 이 형태로 온다. */
function isBlockedByPolicy(e: unknown): boolean {
  return e instanceof FirebaseError && /BLOCKING_FUNCTION|PERMISSION_DENIED|허용되지 않은 위치/.test(e.message);
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, toAdminEmail(id), password);
      // 2단계 인증을 아직 등록하지 않은 관리자: 관리자 레이아웃이 등록 화면을 보여준다.
      router.push("/admin");
    } catch (err) {
      if (err instanceof FirebaseError && err.code === "auth/multi-factor-auth-required") {
        const r = getMultiFactorResolver(auth, err as MultiFactorError);
        if (r.hints.some((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID)) {
          setResolver(r);
        } else {
          setError("등록된 인증 앱이 없습니다. 시스템 담당자에게 문의해주세요.");
        }
      } else if (isBlockedByPolicy(err)) {
        setError("허용되지 않은 위치(IP)에서는 관리자 로그인을 할 수 없습니다.");
      } else {
        setError("로그인에 실패했습니다. 아이디와 비밀번호를 확인해주세요.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!resolver) return;
    const hint = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
    if (!hint) return;
    setError(null);
    setLoading(true);
    try {
      await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code.trim()));
      router.push("/admin");
    } catch (err) {
      if (err instanceof FirebaseError && err.code === "auth/multi-factor-auth-required") {
        setError("인증 시간이 지났습니다. 처음부터 다시 로그인해주세요.");
        setResolver(null);
      } else if (isBlockedByPolicy(err)) {
        setError("허용되지 않은 위치(IP)에서는 관리자 로그인을 할 수 없습니다.");
        setResolver(null);
      } else {
        setError("인증번호가 맞지 않습니다. 인증 앱의 6자리 번호를 다시 확인해주세요.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm px-4 py-16 sm:px-6">
      <h1 className="text-xl font-extrabold text-foreground">관리자 로그인</h1>
      <p className="mt-1.5 text-sm text-muted">사업단 담당자 계정으로 로그인해주세요.</p>
      <Card className="mt-6">
        {!resolver ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted">아이디</label>
              <Input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted">비밀번호</label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
            {error && <p className="text-sm font-medium text-danger">{error}</p>}
            <Button type="submit" loading={loading}>
              로그인
            </Button>
          </form>
        ) : (
          <form onSubmit={handleOtp} className="flex flex-col gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted">인증 앱 6자리 번호</label>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            {error && <p className="text-sm font-medium text-danger">{error}</p>}
            <Button type="submit" loading={loading} disabled={code.length !== 6}>
              확인
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
