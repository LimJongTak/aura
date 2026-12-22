"use client";

import { useCallback, useEffect, useState } from "react";
import { ConsolePageSkeleton } from "@/components/ui/Skeleton";
import { FirebaseError } from "firebase/app";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAdminUser } from "@/lib/auth/useAdminUser";
import {
  createAdminAccount,
  deleteAdminAccount,
  getAdminAccessConfig,
  listAdminAccounts,
  resendAdminSetupEmail,
  resetAdminMfa,
  setAdminAllowedIps,
  setAdminDisabled,
  type AdminAccessConfig,
  type AdminAccount,
} from "@/lib/firestore/adminAccounts";
import { cn } from "@/lib/utils/cn";

function errorMessage(e: unknown): string {
  // Callable 함수 오류(FirebaseError)의 message에는 서버가 보낸 안내 문구가 그대로 들어 있다.
  // SDK가 끝에 붙이는 " [403]" 같은 상태 코드는 뺀다.
  if (e instanceof FirebaseError) return e.message.replace(/\s*\[\d{3}\]$/, "") || "처리에 실패했습니다.";
  if (e instanceof Error && e.message) return e.message;
  return "처리에 실패했습니다. 잠시 후 다시 시도해주세요.";
}

function formatDate(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });
}

function Pill({ tone, children }: { tone: "ok" | "warn" | "danger" | "info"; children: React.ReactNode }) {
  const classes = {
    ok: "bg-success-light text-success",
    warn: "bg-warning-light text-warning",
    danger: "bg-danger-light text-danger",
    info: "bg-primary-light text-primary-dark",
  }[tone];
  return <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", classes)}>{children}</span>;
}

/** 최고 관리자 전용: 사업단 담당자 관리자 계정 발급·정지·삭제, 인증 앱 초기화, 관리자 로그인 허용 IP 관리. */
export default function AdminAccountsPage() {
  const { isSuper } = useAdminUser();
  const [accounts, setAccounts] = useState<AdminAccount[] | null>(null);
  const [access, setAccess] = useState<AdminAccessConfig | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [ipDraft, setIpDraft] = useState("");

  const reload = useCallback(async () => {
    try {
      const [list, config] = await Promise.all([listAdminAccounts(), getAdminAccessConfig()]);
      setAccounts(list);
      setAccess(config);
      setIpDraft(config.allowedIps.join("\n"));
    } catch (e) {
      setMessage({ tone: "danger", text: errorMessage(e) });
      setAccounts([]);
    }
  }, []);

  useEffect(() => {
    if (isSuper) void reload();
  }, [isSuper, reload]);

  async function run(key: string, action: () => Promise<string | void>) {
    setBusy(key);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ tone: "ok", text });
      await reload();
    } catch (e) {
      setMessage({ tone: "danger", text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  }

  if (!isSuper) {
    return (
      <div className="flex-1">
        <PageHeader title="관리자 계정" />
        <p className="mt-6 text-sm text-muted">최고 관리자만 볼 수 있는 화면입니다.</p>
      </div>
    );
  }

  if (!accounts || !access) return <ConsolePageSkeleton />;

  const myIpAllowed = access.allowedIps.includes(access.myIp);

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <PageHeader
        title="관리자 계정"
        description="사업단 담당자 관리자 계정을 발급하고, 관리자 로그인을 허용할 장소(IP)를 관리합니다."
      />

      {message && (
        <p
          className={cn(
            "rounded-xl px-4 py-3 text-sm font-medium",
            message.tone === "ok" ? "bg-success-light text-success" : "bg-danger-light text-danger"
          )}
        >
          {message.text}
        </p>
      )}

      <Card>
        <h2 className="text-base font-bold text-foreground">담당자 계정 발급</h2>
        <p className="mt-1 text-sm text-muted">
          입력한 이메일로 비밀번호 설정 메일이 갑니다. 담당자는 비밀번호를 정한 뒤 허용된 IP에서 로그인하고, 처음
          로그인할 때 인증 앱(OTP)을 등록합니다. 담당자는 계정·IP 관리를 제외한 모든 관리자 기능을 쓸 수 있습니다.
        </p>
        <form
          className="mt-4 flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void run("create", async () => {
              const result = await createAdminAccount(newEmail.trim(), newName.trim());
              setNewEmail("");
              setNewName("");
              return result.emailSent
                ? "계정을 발급하고 비밀번호 설정 메일을 보냈습니다."
                : "계정은 발급했지만 메일 발송에 실패했습니다. 목록에서 '설정 메일 재발송'을 눌러주세요.";
            });
          }}
        >
          <Input placeholder="이름 (예: 홍길동)" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={30} />
          <Input
            type="email"
            placeholder="이메일 (예: name@scnu.ac.kr)"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
          <Button type="submit" loading={busy === "create"} disabled={!newName.trim() || !newEmail.trim()} className="shrink-0">
            발급
          </Button>
        </form>
      </Card>

      <Card>
        <h2 className="text-base font-bold text-foreground">관리자 목록</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-2 pr-3 font-semibold">이름 / 이메일</th>
                <th className="py-2 pr-3 font-semibold">권한</th>
                <th className="py-2 pr-3 font-semibold">상태</th>
                <th className="py-2 pr-3 font-semibold">최근 로그인</th>
                <th className="py-2 font-semibold">관리</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.uid} className="border-b border-border/60 align-top">
                  <td className="py-3 pr-3">
                    <p className="font-semibold text-foreground">{a.name ?? "-"}</p>
                    <p className="text-xs text-muted">{a.email}</p>
                  </td>
                  <td className="py-3 pr-3">
                    {a.role === "super" ? <Pill tone="info">최고 관리자</Pill> : <Pill tone="ok">담당자</Pill>}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex flex-wrap gap-1">
                      {a.disabled ? <Pill tone="danger">정지</Pill> : <Pill tone="ok">사용 중</Pill>}
                      {a.mfaEnrolled ? <Pill tone="ok">OTP 등록</Pill> : <Pill tone="warn">OTP 미등록</Pill>}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-xs text-muted">{formatDate(a.lastSignInAt)}</td>
                  <td className="py-3">
                    {a.role === "super" ? (
                      <span className="text-xs text-muted">-</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busy === `resend-${a.uid}`}
                          onClick={() =>
                            run(`resend-${a.uid}`, async () => {
                              await resendAdminSetupEmail(a.uid);
                              return `${a.email}로 비밀번호 설정 메일을 다시 보냈습니다.`;
                            })
                          }
                        >
                          설정 메일 재발송
                        </Button>
                        {a.mfaEnrolled && (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busy === `mfa-${a.uid}`}
                            onClick={() => {
                              if (!confirm(`${a.name ?? a.email}님의 인증 앱 등록을 초기화할까요? 다음 로그인 때 다시 등록합니다.`)) return;
                              void run(`mfa-${a.uid}`, async () => {
                                await resetAdminMfa(a.uid);
                                return "인증 앱 등록을 초기화했습니다.";
                              });
                            }}
                          >
                            OTP 초기화
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busy === `disable-${a.uid}`}
                          onClick={() =>
                            run(`disable-${a.uid}`, async () => {
                              await setAdminDisabled(a.uid, !a.disabled);
                              return a.disabled ? "계정 정지를 해제했습니다." : "계정을 정지했습니다. 로그인 세션도 끊었습니다.";
                            })
                          }
                        >
                          {a.disabled ? "정지 해제" : "정지"}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          loading={busy === `delete-${a.uid}`}
                          onClick={() => {
                            if (!confirm(`${a.name ?? a.email} 관리자 계정을 삭제할까요? 되돌릴 수 없습니다.`)) return;
                            void run(`delete-${a.uid}`, async () => {
                              await deleteAdminAccount(a.uid);
                              return "계정을 삭제했습니다.";
                            });
                          }}
                        >
                          삭제
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-bold text-foreground">관리자 로그인 허용 IP</h2>
        <p className="mt-1 text-sm text-muted">
          모든 관리자 계정은 여기 적힌 IP에서만 로그인할 수 있습니다. 한 줄에 하나씩 적어주세요(예: 211.227.152.209,
          203.0.113.0/24). 담당자 PC의 공인 IP는 담당자가 이 사이트에 접속한 상태에서 &quot;내 IP 확인&quot; 사이트로 알
          수 있습니다.
        </p>
        <p className="mt-2 text-sm">
          지금 접속한 IP: <span className="font-mono font-semibold">{access.myIp}</span>{" "}
          {myIpAllowed ? <Pill tone="ok">허용됨</Pill> : <Pill tone="warn">목록에 없음</Pill>}
        </p>
        <textarea
          className="mt-3 h-32 w-full rounded-xl border border-border p-3 font-mono text-sm outline-none focus:border-primary"
          value={ipDraft}
          onChange={(e) => setIpDraft(e.target.value)}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            loading={busy === "ips"}
            onClick={() =>
              run("ips", async () => {
                const ips = ipDraft
                  .split(/[\s,]+/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                const saved = await setAdminAllowedIps(ips);
                if (!saved.cloudflareSynced) {
                  throw new Error(
                    `허용 IP ${saved.allowedIps.length}개는 저장했지만 Cloudflare 목록 반영에 실패했습니다. 새로 추가한 IP에서는 관리자 페이지가 열리지 않을 수 있으니 시스템 담당자에게 알려주세요.`
                  );
                }
                return `허용 IP ${saved.allowedIps.length}개를 저장했습니다. (Cloudflare 반영 완료)`;
              })
            }
          >
            저장
          </Button>
          {!myIpAllowed && (
            <Button variant="outline" onClick={() => setIpDraft((d) => `${d.trim()}\n${access.myIp}`.trim())}>
              지금 IP 추가
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-bold text-foreground">최근 관리자 로그인 시도</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-2 pr-3 font-semibold">시각</th>
                <th className="py-2 pr-3 font-semibold">계정</th>
                <th className="py-2 pr-3 font-semibold">IP</th>
                <th className="py-2 font-semibold">결과</th>
              </tr>
            </thead>
            <tbody>
              {access.logs.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-xs text-muted">
                    기록이 없습니다.
                  </td>
                </tr>
              )}
              {access.logs.map((l, i) => (
                <tr key={i} className="border-b border-border/60">
                  <td className="py-2 pr-3 text-xs text-muted">{formatDate(l.at)}</td>
                  <td className="py-2 pr-3">{l.email ?? "-"}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{l.ip ?? "-"}</td>
                  <td className="py-2">{l.allowed ? <Pill tone="ok">허용</Pill> : <Pill tone="danger">차단</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
