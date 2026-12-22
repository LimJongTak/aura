"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ConsolePageSkeleton } from "@/components/ui/Skeleton";
import { FirebaseError } from "firebase/app";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAdminUser } from "@/lib/auth/useAdminUser";
import {
  getSecurityOverview,
  SECURITY_EVENT_LABELS,
  SECURITY_FN_LABELS,
  type SecurityEventType,
  type SecurityOverview,
} from "@/lib/firestore/securityLogs";
import { cn } from "@/lib/utils/cn";
import { RateLimitPanel, SecurityManualPanel } from "@/components/admin/SecurityPanels";

const PERIODS = [
  { days: 1, label: "24시간" },
  { days: 7, label: "7일" },
  { days: 30, label: "30일" },
  { days: 90, label: "90일" },
] as const;

type Tab = "events" | "signIns" | "dataAccess" | "limits" | "manual";

function formatDate(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });
}

/** userAgent → "Chrome · Windows" 정도로 줄인다. */
function shortAgent(ua: string | null): string {
  if (!ua) return "-";
  const browser = /Edg\//.test(ua) ? "Edge" : /Whale\//.test(ua) ? "Whale" : /KAKAOTALK/i.test(ua) ? "카카오톡" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "기타";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "기타";
  return `${browser} · ${os}`;
}

function Pill({ tone, children }: { tone: "ok" | "warn" | "danger" | "info"; children: React.ReactNode }) {
  const classes = {
    ok: "bg-success-light text-success",
    warn: "bg-warning-light text-warning",
    danger: "bg-danger-light text-danger",
    info: "bg-primary-light text-primary-dark",
  }[tone];
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", classes)}>{children}</span>;
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" | "danger" }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className={cn("mt-1 text-2xl font-extrabold", value > 0 && tone === "danger" ? "text-danger" : value > 0 && tone === "warn" ? "text-warning" : "text-foreground")}>
        {value.toLocaleString("ko-KR")}
      </p>
    </Card>
  );
}

function Empty({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="py-6 text-center text-xs text-muted">
        이 기간에 기록이 없습니다.
      </td>
    </tr>
  );
}

/** 최고 관리자 전용: 관리자 로그인 IP 기록, 보안 감지(대입·봇·한도 초과 등), 개인정보 열람·내보내기 기록. */
export default function AdminSecurityPage() {
  const { isSuper } = useAdminUser();
  const [days, setDays] = useState<number>(7);
  const [tab, setTab] = useState<Tab>("events");
  const [data, setData] = useState<SecurityOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (d: number) => {
    setLoading(true);
    setError(null);
    try {
      setData(await getSecurityOverview(d));
    } catch (e) {
      setError(e instanceof FirebaseError && e.message ? e.message.replace(/\s*\[\d{3}\]$/, "") : "보안 로그를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSuper) void load(days);
  }, [isSuper, days, load]);

  const summary = useMemo(() => {
    if (!data) return null;
    const danger = data.events.filter((e) => SECURITY_EVENT_LABELS[e.type as SecurityEventType]?.tone === "danger");
    return {
      offsite: data.signIns.filter((s) => !s.allowed).length,
      signIns: data.signIns.length,
      dangerEvents: danger.reduce((n, e) => n + e.count, 0),
      warnEvents: data.events.filter((e) => !danger.includes(e)).reduce((n, e) => n + e.count, 0),
      dataAccess: data.dataAccess.length,
    };
  }, [data]);

  if (!isSuper) {
    return (
      <div className="flex-1">
        <PageHeader title="보안 로그" />
        <p className="mt-6 text-sm text-muted">최고 관리자만 볼 수 있는 화면입니다.</p>
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-5">
      <PageHeader
        title="보안 로그"
        description="관리자 로그인 IP, 자동 감지된 공격 의심 기록, 개인정보 열람·내보내기 기록을 확인합니다."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load(days)} disabled={loading}>
            <RefreshCw size={14} className={cn(loading && "animate-spin")} /> 새로고침
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-1">
        {PERIODS.map((p) => (
          <button
            key={p.days}
            type="button"
            onClick={() => setDays(p.days)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition",
              days === p.days ? "bg-primary text-white" : "text-muted hover:bg-surface"
            )}
          >
            최근 {p.label}
          </button>
        ))}
      </div>

      {error && <p className="rounded-xl bg-danger-light px-4 py-3 text-sm font-medium text-danger">{error}</p>}
      {!data || !summary ? (
        <ConsolePageSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="공격 의심(잠금·무단 호출)" value={summary.dangerEvents} tone="danger" />
            <Stat label="주의(한도 초과·봇 의심)" value={summary.warnEvents} tone="warn" />
            <Stat label="허용 IP 밖 관리자 로그인" value={summary.offsite} tone="warn" />
            <Stat label="관리자 로그인" value={summary.signIns} />
            <Stat label="개인정보 열람·내보내기" value={summary.dataAccess} />
          </div>

          <Card className="p-0">
            <div className="flex flex-wrap gap-1 border-b border-border px-4 py-2">
              {(
                [
                  ["events", `보안 감지 (${data.events.length})`],
                  ["signIns", `관리자 로그인 IP (${data.signIns.length})`],
                  ["dataAccess", `개인정보 열람·관리 기록 (${data.dataAccess.length})`],
                  ["limits", "IP 횟수 제한 · 차단"],
                  ["manual", "보안 매뉴얼"],
                ] as [Tab, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                    tab === key ? "bg-primary-light text-primary-dark" : "text-muted hover:bg-surface"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto p-4">
              {tab === "events" && (
                <>
                  <p className="mb-3 text-xs text-muted">
                    같은 출처의 같은 종류 기록은 1시간 단위로 묶어 횟수로 보여줍니다. IP는 끝자리를 가려 저장하며 90일 뒤 자동으로
                    지워집니다.
                  </p>
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted">
                        <th className="py-2 pr-3 font-semibold">마지막 발생</th>
                        <th className="py-2 pr-3 font-semibold">종류</th>
                        <th className="py-2 pr-3 font-semibold">기능</th>
                        <th className="py-2 pr-3 font-semibold">출처(IP·대상)</th>
                        <th className="py-2 text-right font-semibold">횟수</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.events.length === 0 && <Empty cols={5} />}
                      {data.events.map((e, i) => {
                        const meta = SECURITY_EVENT_LABELS[e.type as SecurityEventType];
                        return (
                          <tr key={i} className="border-b border-border/60 align-top">
                            <td className="whitespace-nowrap py-2 pr-3 text-xs text-muted">{formatDate(e.lastAt)}</td>
                            <td className="py-2 pr-3">
                              <span title={meta?.hint}>
                                <Pill tone={meta?.tone ?? "info"}>{meta?.label ?? e.type}</Pill>
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-xs">{SECURITY_FN_LABELS[e.fn] ?? e.fn}</td>
                            <td className="py-2 pr-3 font-mono text-xs">
                              {[e.ipMasked, e.subject].filter(Boolean).join(" · ") || "-"}
                            </td>
                            <td className="py-2 text-right font-bold">{e.count.toLocaleString("ko-KR")}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <ul className="mt-4 space-y-1 text-xs text-muted">
                    {(Object.keys(SECURITY_EVENT_LABELS) as SecurityEventType[]).map((k) => (
                      <li key={k}>
                        <span className="font-semibold text-foreground">{SECURITY_EVENT_LABELS[k].label}</span> —{" "}
                        {SECURITY_EVENT_LABELS[k].hint}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {tab === "signIns" && (
                <>
                  <p className="mb-3 text-xs text-muted">
                    &ldquo;허용 IP 밖&rdquo; 로그인은 본인과 최고 관리자에게 알림 메일이 갑니다. 본인이 등록 기기로 접속한 게 아니면
                    관리자 계정 화면에서 해당 계정을 정지하세요.
                  </p>
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted">
                        <th className="py-2 pr-3 font-semibold">시각</th>
                        <th className="py-2 pr-3 font-semibold">계정</th>
                        <th className="py-2 pr-3 font-semibold">IP</th>
                        <th className="py-2 pr-3 font-semibold">기기</th>
                        <th className="py-2 font-semibold">위치</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.signIns.length === 0 && <Empty cols={5} />}
                      {data.signIns.map((s, i) => (
                        <tr key={i} className="border-b border-border/60">
                          <td className="whitespace-nowrap py-2 pr-3 text-xs text-muted">{formatDate(s.at)}</td>
                          <td className="py-2 pr-3">{s.email ?? "-"}</td>
                          <td className="py-2 pr-3 font-mono text-xs">{s.ip ?? "-"}</td>
                          <td className="py-2 pr-3 text-xs" title={s.userAgent ?? undefined}>
                            {shortAgent(s.userAgent)}
                          </td>
                          <td className="py-2">{s.allowed ? <Pill tone="ok">허용 IP</Pill> : <Pill tone="warn">허용 IP 밖</Pill>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              {tab === "limits" && <RateLimitPanel />}
              {tab === "manual" && <SecurityManualPanel />}

              {tab === "dataAccess" && (
                <>
                  <p className="mb-3 text-xs text-muted">
                    관리자가 연락처·계좌 같은 개인정보 원문을 열람하거나 내려받은 기록과 관리자 계정 변경 기록입니다.
                  </p>
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted">
                        <th className="py-2 pr-3 font-semibold">시각</th>
                        <th className="py-2 pr-3 font-semibold">종류</th>
                        <th className="py-2 pr-3 font-semibold">관리자</th>
                        <th className="py-2 pr-3 text-right font-semibold">건수</th>
                        <th className="py-2 font-semibold">내용</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.dataAccess.length === 0 && <Empty cols={5} />}
                      {data.dataAccess.map((l, i) => (
                        <tr key={i} className="border-b border-border/60">
                          <td className="whitespace-nowrap py-2 pr-3 text-xs text-muted">{formatDate(l.at)}</td>
                          <td className="py-2 pr-3 text-xs font-semibold">{l.kind}</td>
                          <td className="py-2 pr-3 text-xs">{l.by ?? "-"}</td>
                          <td className="py-2 pr-3 text-right">{l.count.toLocaleString("ko-KR")}</td>
                          <td className="py-2 text-xs text-muted">{l.note || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
