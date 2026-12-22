"use client";

import { useEffect, useState } from "react";
import { CardStackSkeleton } from "@/components/ui/Skeleton";
import { FirebaseError } from "firebase/app";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { getRateLimitConfig, setRateLimitConfig, type RateLimitConfig } from "@/lib/firestore/securityLogs";
import { INCIDENT_STEPS, RATE_LIMIT_ADVICE, SUSPICION_RULES } from "@/lib/admin/securityManual";
import { cn } from "@/lib/utils/cn";

type Draft = Record<string, { limit: string; windowMinutes: string }>;

/** 로그인 없이 쓰는 기능의 IP별 호출 한도(묶음별)와 차단 IP 목록. 저장하면 1분 안에 모든 서버 기능에 반영된다. */
export function RateLimitPanel() {
  const [config, setConfig] = useState<RateLimitConfig | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [ips, setIps] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  async function load() {
    const c = await getRateLimitConfig();
    setConfig(c);
    setDraft(Object.fromEntries(c.categories.map((k) => [k.key, { limit: String(k.limit), windowMinutes: String(k.windowMinutes) }])));
    setIps(c.blockedIps.join("\n"));
  }

  useEffect(() => {
    load().catch((e) => setMessage({ tone: "danger", text: e instanceof FirebaseError ? e.message : "설정을 불러오지 못했습니다." }));
  }, []);

  async function save() {
    if (!config) return;
    setBusy(true);
    setMessage(null);
    try {
      const limits = Object.fromEntries(
        config.categories.map((c) => [c.key, { limit: Number(draft[c.key]?.limit), windowMinutes: Number(draft[c.key]?.windowMinutes) }])
      );
      const list = ips
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await setRateLimitConfig(limits, list);
      await load();
      setMessage({ tone: "ok", text: "저장했어요. 1분 안에 모든 기능에 반영됩니다." });
    } catch (e) {
      setMessage({ tone: "danger", text: e instanceof FirebaseError && e.message ? e.message : "저장하지 못했습니다." });
    } finally {
      setBusy(false);
    }
  }

  function resetToDefault() {
    if (!config) return;
    setDraft(
      Object.fromEntries(config.categories.map((k) => [k.key, { limit: String(k.defaultLimit), windowMinutes: String(k.defaultWindowMinutes) }]))
    );
  }

  if (!config) return message ? <p className="text-sm text-danger">{message.text}</p> : <CardStackSkeleton heights={["h-40", "h-56"]} />;

  return (
    <div className="space-y-5">
      <p className="text-xs text-muted">
        로그인 없이 쓸 수 있는 기능을 한 IP가 정해진 시간 안에 몇 번까지 부를 수 있는지 정합니다. 넘으면 그 IP는 잠시
        &ldquo;요청이 너무 많습니다&rdquo; 안내를 받고, 보안 감지에 &ldquo;호출 한도 초과&rdquo;로 기록됩니다. 학교 와이파이처럼
        여러 학생이 IP 하나를 함께 쓰므로 권장 범위 아래로는 낮추지 마세요.
      </p>

      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted">
            <th className="py-2 pr-3 font-semibold">기능 묶음</th>
            <th className="py-2 pr-3 font-semibold">권장</th>
            <th className="py-2 pr-3 font-semibold">기본</th>
            <th className="py-2 pr-3 font-semibold">현재 설정</th>
          </tr>
        </thead>
        <tbody>
          {config.categories.map((c) => (
            <tr key={c.key} className="border-b border-border/60 align-middle">
              <td className="py-2.5 pr-3">
                <p className="font-semibold">{c.label}</p>
                {c.custom && <p className="text-[11px] font-semibold text-warning">기본값에서 변경됨</p>}
              </td>
              <td className="py-2.5 pr-3 text-xs text-muted">{c.recommended}</td>
              <td className="py-2.5 pr-3 text-xs text-muted">
                {c.defaultWindowMinutes}분 {c.defaultLimit}회
              </td>
              <td className="py-2.5 pr-3">
                <div className="flex items-center gap-1.5 text-xs">
                  <Input
                    type="number"
                    min={1}
                    max={1440}
                    className="w-20 py-1.5"
                    value={draft[c.key]?.windowMinutes ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, [c.key]: { ...d[c.key], windowMinutes: e.target.value } }))}
                  />
                  분에
                  <Input
                    type="number"
                    min={c.min}
                    max={1000}
                    className="w-20 py-1.5"
                    value={draft[c.key]?.limit ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, [c.key]: { ...d[c.key], limit: e.target.value } }))}
                  />
                  회 <span className="text-muted">(최소 {c.min})</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div>
        <label className="mb-1.5 block text-sm font-bold text-foreground">차단 IP · 대역</label>
        <p className="mb-2 text-xs text-muted">
          한 줄에 하나씩 적습니다(예: 203.0.113.7, 203.0.113.0/24). 여기 적힌 곳에서는 가입·인증메일·로그인·조회 등 로그인 없이
          쓰는 기능을 모두 쓸 수 없습니다. 지금 내 IP: <span className="font-mono">{config.myIp}</span> (넣으면 저장이 거부됩니다)
        </p>
        <textarea
          value={ips}
          onChange={(e) => setIps(e.target.value)}
          rows={4}
          placeholder="203.0.113.0/24"
          className="w-full rounded-xl border border-border bg-white px-3 py-2 font-mono text-sm outline-none focus:border-primary"
        />
      </div>

      {message && (
        <p
          className={cn(
            "rounded-xl px-4 py-3 text-sm font-medium",
            message.tone === "ok" ? "bg-primary-light/60 text-primary-dark" : "bg-danger-light text-danger"
          )}
        >
          {message.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} loading={busy}>
          저장
        </Button>
        <Button variant="outline" onClick={resetToDefault} disabled={busy}>
          기본값으로 채우기
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {RATE_LIMIT_ADVICE.map((a) => (
          <div key={a.title} className="rounded-xl bg-surface p-4">
            <p className="text-sm font-bold text-foreground">{a.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">{a.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 보안 로그를 어떻게 읽고, 어느 정도부터 의심하고, 무엇을 해야 하는지. */
export function SecurityManualPanel() {
  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-sm font-bold text-foreground">이 정도면 의심하세요</h3>
        <p className="mt-1 text-xs text-muted">
          수치는 이 사이트 규모(재학생 수백 명, 학교 와이파이 공유 IP) 기준 권장값입니다. &ldquo;의심&rdquo; 단계는 기록을 더 살펴보고,
          &ldquo;즉시 조치&rdquo; 단계는 아래 대응 절차를 바로 시작하세요.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="w-40 py-2 pr-3 font-semibold">항목</th>
                <th className="py-2 pr-3 font-semibold">정상 범위</th>
                <th className="py-2 pr-3 font-semibold text-warning">의심</th>
                <th className="py-2 font-semibold text-danger">즉시 조치</th>
              </tr>
            </thead>
            <tbody>
              {SUSPICION_RULES.map((r) => (
                <tr key={r.what} className="border-b border-border/60 align-top">
                  <td className="py-2.5 pr-3 font-semibold">{r.what}</td>
                  <td className="py-2.5 pr-3 text-xs text-muted">{r.normal}</td>
                  <td className="py-2.5 pr-3 text-xs">{r.suspect}</td>
                  <td className="py-2.5 text-xs">{r.act}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h3 className="text-sm font-bold text-foreground">보안 사고 대응 절차</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-foreground">
          {INCIDENT_STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>

      <section>
        <h3 className="text-sm font-bold text-foreground">정기 점검 (월 1회 권장)</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
          <li>보안 로그를 &ldquo;최근 30일&rdquo;로 놓고 공격 의심(빨간 숫자)이 0인지 확인</li>
          <li>관리자 로그인 IP에 모르는 IP·기기가 없는지 확인</li>
          <li>개인정보 열람·내보내기 기록이 실제 업무(지급·명단 작업)와 맞는지 확인</li>
          <li>관리자 계정 화면에서 퇴사·휴직자 계정을 비활성화했는지 확인</li>
          <li>차단 IP 목록에 더 이상 필요 없는 항목이 있으면 정리</li>
        </ul>
      </section>
    </div>
  );
}
