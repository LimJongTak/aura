"use client";

import { useEffect, useMemo, useState } from "react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Ban, CheckCircle2, Download, FileBadge, Pencil, RotateCcw, Search, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/admin/PageHeader";
import { callableErrorMessage } from "@/components/auth/PasswordUi";
import { listAllAdvancedPayments } from "@/lib/firestore/scholarshipPayments";
import {
  LIMIT_PERIOD_LABELS,
  VERIFICATION_LABELS,
  downloadCertificatesAsAdmin,
  getNextCertificateSeq,
  issueCertificates,
  listCertificateIdentityStatus,
  saveCertificateSettings,
  setCertificateBirthDates,
  subscribeCertificateDownloads,
  subscribeCertificateSettings,
  subscribeCertificates,
  updateCertificate,
  businessYearOf,
  uploadCertificateTemplate,
  type CertificateEditableFields,
  type IssueCertificatesResult,
} from "@/lib/firestore/certificates";
import type {
  Certificate,
  CertificateDownloadLog,
  CertificateLimitPeriod,
  CertificateSettings,
  CertificateVerification,
  ScholarshipPayment,
} from "@/types/models";
import { cn } from "@/lib/utils/cn";

function todayKst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function fmtDateTime(ms: number | null | undefined): string {
  if (!ms) return "-";
  return new Date(ms).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const STATUS_FILTERS = ["전체", "발급", "차단", "취소"] as const;

/**
 * 이수증 관리 — 중고급 이수 장학금 지급완료 학생에게 이어지는 번호로 이수증을 발급하고, 학생 내려받기의
 * 본인확인 방법·횟수 제한·개별 차단을 관리한다. PDF는 서버(Cloud Functions)에서만 만든다.
 */
export default function AdminCertificatesPage() {
  const [certs, setCerts] = useState<Certificate[] | null>(null);
  const [settings, setSettings] = useState<CertificateSettings | null>(null);
  const [payments, setPayments] = useState<ScholarshipPayment[]>([]);
  const [identity, setIdentity] = useState<{ phone: Set<string>; birth: Set<string> } | null>(null);
  const [logs, setLogs] = useState<CertificateDownloadLog[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("전체");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [editing, setEditing] = useState<Certificate | null>(null);
  const [birthModal, setBirthModal] = useState(false);

  useEffect(() => {
    const u1 = subscribeCertificates(setCerts, () => setLoadError("이수증 목록을 불러오지 못했어요."));
    const u2 = subscribeCertificateSettings(setSettings);
    const u3 = subscribeCertificateDownloads(setLogs);
    listAllAdvancedPayments()
      .then(setPayments)
      .catch(() => setPayments([]));
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  function refreshIdentity() {
    listCertificateIdentityStatus()
      .then(setIdentity)
      .catch(() => setIdentity(null));
  }
  useEffect(refreshIdentity, []);

  const issuedKeys = useMemo(() => new Set((certs ?? []).map((c) => c.sourceKey)), [certs]);
  const pending = useMemo(
    () =>
      payments
        .filter((p) => !issuedKeys.has(`${p.semester}|${p.studentId}`))
        .sort((a, b) => a.studentName.localeCompare(b.studentName, "ko")),
    [payments, issuedKeys]
  );

  const filtered = useMemo(() => {
    const kw = keyword.trim();
    return (certs ?? []).filter((c) => {
      const statusOk =
        statusFilter === "전체" ||
        (statusFilter === "취소" && c.status === "취소") ||
        (statusFilter === "차단" && c.status === "발급" && c.downloadBlocked) ||
        (statusFilter === "발급" && c.status === "발급" && !c.downloadBlocked);
      return statusOk && (!kw || c.studentId.includes(kw) || c.name.includes(kw) || c.serial.includes(kw) || c.department.includes(kw));
    });
  }, [certs, keyword, statusFilter]);

  const selectedCerts = filtered.filter((c) => selected.has(c.serial));
  const allChecked = filtered.length > 0 && filtered.every((c) => selected.has(c.serial));
  const certBySerial = useMemo(() => new Map((certs ?? []).map((c) => [c.serial, c])), [certs]);

  async function run(action: () => Promise<string | void>, fallback: string) {
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ tone: "ok", text });
    } catch (err) {
      setMessage({ tone: "error", text: callableErrorMessage(err, fallback) });
    } finally {
      setBusy(false);
    }
  }

  async function downloadPdf(targets: Certificate[], mode: "merged" | "split") {
    await run(async () => {
      const { skipped } = await downloadCertificatesAsAdmin(targets, mode);
      return skipped > 0 ? `발급 취소된 ${skipped}건은 빼고 내려받았어요.` : undefined;
    }, "PDF를 만들지 못했어요. 양식이 등록됐는지 확인해주세요.");
  }

  return (
    <div>
      <PageHeader
        title="이수증 관리"
        description="중고급 이수 장학금 지급완료 학생에게 번호를 이어 이수증을 발급하고, 학생이 내려받는 조건을 관리합니다."
        actions={
          <Button variant="outline" size="sm" onClick={() => setBirthModal(true)}>
            생년월일 등록
          </Button>
        }
      />

      {loadError && <p className="mt-4 text-sm font-medium text-danger">{loadError}</p>}
      {settings && !settings.templateUpdatedAt && (
        <p className="mt-4 rounded-xl bg-danger-light px-4 py-3 text-sm text-danger">
          이수증 배경 양식(직인 포함 이미지)이 아직 등록되지 않았어요. 아래 설정의 &ldquo;양식 교체&rdquo;에서 올려야 PDF를 만들 수
          있어요.
        </p>
      )}
      {message && (
        <p
          className={cn(
            "mt-4 rounded-xl px-4 py-3 text-sm font-medium",
            message.tone === "ok" ? "bg-primary-light/60 text-primary-dark" : "bg-danger-light text-danger"
          )}
        >
          {message.text}
        </p>
      )}

      <PendingCard pending={pending} busy={busy} onIssue={(keys, date) =>
        run(async () => {
          const r = await issueCertificates({ keys, issueDate: date });
          return issueResultText(r);
        }, "발급하지 못했어요.")
      } />

      {settings && <SettingsCard settings={settings} />}

      <Card className="mt-6 p-0">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="font-bold text-foreground">
            발급된 이수증 <span className="text-sm font-semibold text-muted">({filtered.length}건)</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="번호·학번·이름·학과"
                className="w-48 py-2 pl-9"
              />
            </div>
            <span className="text-xs font-semibold text-muted">
              {selectedCerts.length > 0 ? `선택 ${selectedCerts.length}건` : `목록 전체 ${filtered.length}건`}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || filtered.length === 0}
              title="모든 이수증을 PDF 한 파일에 담아 받습니다."
              onClick={() => downloadPdf(selectedCerts.length > 0 ? selectedCerts : filtered, "merged")}
            >
              <Download size={15} /> 한 파일(PDF)
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || filtered.length === 0}
              title="한 명씩 나눈 PDF(이수증_번호_이름.pdf)를 ZIP 하나로 묶어 받습니다."
              onClick={() => downloadPdf(selectedCerts.length > 0 ? selectedCerts : filtered, "split")}
            >
              <Download size={15} /> 개별 파일(ZIP)
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-2">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                statusFilter === s ? "bg-primary text-white" : "text-muted hover:bg-surface"
              )}
            >
              {s === "차단" ? "내려받기 차단" : s === "취소" ? "발급 취소" : s}
            </button>
          ))}
          {selectedCerts.length > 0 && (
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-primary-dark">{selectedCerts.length}건 선택</span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await Promise.all(selectedCerts.map((c) => updateCertificate(c.serial, { downloadBlocked: true })));
                    setSelected(new Set());
                    return `${selectedCerts.length}건의 내려받기를 막았어요.`;
                  }, "처리하지 못했어요.")
                }
              >
                내려받기 차단
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await Promise.all(selectedCerts.map((c) => updateCertificate(c.serial, { downloadBlocked: false })));
                    setSelected(new Set());
                    return `${selectedCerts.length}건의 내려받기를 허용했어요.`;
                  }, "처리하지 못했어요.")
                }
              >
                허용
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const now = Date.now();
                    await Promise.all(selectedCerts.map((c) => updateCertificate(c.serial, { countResetAt: now })));
                    setSelected(new Set());
                    return `${selectedCerts.length}건의 내려받기 횟수를 초기화했어요.`;
                  }, "처리하지 못했어요.")
                }
              >
                <RotateCcw size={14} /> 횟수 초기화
              </Button>
            </span>
          )}
        </div>

        {certs === null ? (
          <TableSkeleton />
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted">발급된 이수증이 없어요.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="border-b border-border bg-surface text-left text-xs font-semibold text-muted">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={() => setSelected(allChecked ? new Set() : new Set(filtered.map((c) => c.serial)))}
                      className="h-4 w-4 accent-primary"
                    />
                  </th>
                  <th className="px-2 py-3">번호</th>
                  <th className="px-2 py-3">학번</th>
                  <th className="px-2 py-3">이름</th>
                  <th className="px-2 py-3">소속</th>
                  <th className="px-2 py-3">과정명</th>
                  <th className="px-2 py-3">이수연도 · 수준</th>
                  <th className="px-2 py-3">발급일</th>
                  <th className="px-2 py-3">본인확인 자료</th>
                  <th className="px-2 py-3">내려받기</th>
                  <th className="px-2 py-3">상태</th>
                  <th className="px-2 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.serial} className="border-b border-border last:border-0 hover:bg-surface/50">
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={selected.has(c.serial)}
                        onChange={() =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.serial)) next.delete(c.serial);
                            else next.add(c.serial);
                            return next;
                          })
                        }
                        className="h-4 w-4 accent-primary"
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 font-semibold text-foreground">{c.serial}</td>
                    <td className="px-2 py-2.5">{c.studentId}</td>
                    <td className="px-2 py-2.5 font-semibold">{c.name}</td>
                    <td className="px-2 py-2.5 text-xs">{c.department}</td>
                    <td className="px-2 py-2.5 text-xs">{c.course}</td>
                    <td className="px-2 py-2.5 text-xs">
                      {c.completionTerm} ·{" "}
                      <select
                        value={c.level}
                        disabled={busy}
                        aria-label={`${c.name} 이수수준`}
                        onChange={(e) =>
                          run(
                            () => updateCertificate(c.serial, { level: e.target.value as Certificate["level"] }),
                            "이수수준을 바꾸지 못했어요."
                          )
                        }
                        className="rounded border border-border bg-transparent px-1 py-0.5 text-xs font-semibold"
                      >
                        <option value="중급">중급</option>
                        <option value="고급">고급</option>
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-xs text-muted">{c.issueDate}</td>
                    <td className="px-2 py-2.5 text-[11px]">
                      <IdentityDot ok={identity?.phone.has(c.studentId)} label="휴대폰" />
                      <IdentityDot ok={identity?.birth.has(c.studentId)} label="생년월일" />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-xs text-muted">
                      {c.downloadCount ?? 0}회 · 최근 {fmtDateTime(c.lastDownloadedAt)}
                      {c.countResetAt > 0 && <p className="text-[11px]">초기화 {fmtDateTime(c.countResetAt)}</p>}
                    </td>
                    <td className="px-2 py-2.5">
                      {c.status === "취소" ? (
                        <Badge tone="danger">발급 취소</Badge>
                      ) : c.downloadBlocked ? (
                        <Badge tone="warning">내려받기 차단</Badge>
                      ) : (
                        <Badge tone="success">발급</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5">
                      <div className="flex items-center gap-1">
                        <IconButton label="PDF" disabled={busy || c.status !== "발급"} onClick={() => downloadPdf([c], "merged")}>
                          <Download size={15} />
                        </IconButton>
                        <IconButton label="수정" disabled={busy} onClick={() => setEditing(c)}>
                          <Pencil size={15} />
                        </IconButton>
                        <IconButton
                          label={c.downloadBlocked ? "내려받기 허용" : "내려받기 차단"}
                          disabled={busy || c.status !== "발급"}
                          onClick={() =>
                            run(
                              () => updateCertificate(c.serial, { downloadBlocked: !c.downloadBlocked }),
                              "처리하지 못했어요."
                            )
                          }
                        >
                          {c.downloadBlocked ? <CheckCircle2 size={15} /> : <Ban size={15} />}
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <LogsCard logs={logs} certBySerial={certBySerial} />

      {editing && (
        <EditModal
          cert={editing}
          onClose={() => setEditing(null)}
          onSave={async (patch) => {
            await updateCertificate(editing.serial, patch);
            setEditing(null);
            setMessage({ tone: "ok", text: `${editing.serial} 이수증을 수정했어요.` });
          }}
        />
      )}
      {birthModal && (
        <BirthDateModal
          onClose={() => setBirthModal(false)}
          onSaved={(text) => {
            setBirthModal(false);
            setMessage({ tone: "ok", text });
            refreshIdentity();
          }}
        />
      )}
    </div>
  );
}

function issueResultText(r: IssueCertificatesResult): string {
  const parts: string[] = [];
  if (r.issued.length > 0) {
    const last = r.issued[r.issued.length - 1].serial;
    parts.push(`${r.issued.length}건 발급 (${r.issued[0].serial}${r.issued.length > 1 ? ` ~ ${last}` : ""}).`);
  } else parts.push("새로 발급한 이수증이 없어요.");
  if (r.skipped.length > 0) {
    parts.push(`발급하지 못함: ${r.skipped.map((s) => `${s.name}(${s.studentId}) — ${s.reason}`).join(", ")}`);
  }
  return parts.join(" ");
}

function IdentityDot({ ok, label }: { ok: boolean | undefined; label: string }) {
  return (
    <span className={cn("mr-1 inline-flex rounded-full px-1.5 py-0.5 font-semibold", ok ? "bg-success-light text-success" : "bg-surface text-muted")}>
      {label} {ok === undefined ? "?" : ok ? "✓" : "✕"}
    </span>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function PendingCard({
  pending,
  busy,
  onIssue,
}: {
  pending: ScholarshipPayment[];
  busy: boolean;
  onIssue: (keys: string[], issueDate: string) => void;
}) {
  const [date, setDate] = useState(todayKst());
  if (pending.length === 0) return null;
  return (
    <Card className="mt-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="flex items-center gap-1.5 font-bold text-foreground">
            <FileBadge size={17} className="text-primary" /> 발급 대기 <span className="text-sm text-muted">{pending.length}명</span>
          </h2>
          <p className="mt-1 text-xs text-muted">
            중고급 이수 장학금이 지급완료됐지만 이수증이 아직 없는 학생이에요. 이름 가나다순으로 다음 번호부터 이어서 매겨요.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted">발급일</label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="py-2" />
          </div>
          <Button
            size="sm"
            loading={busy}
            disabled={!date}
            onClick={() => {
              if (confirm(`${pending.length}명에게 이수증을 발급할까요? 발급한 번호는 다시 쓸 수 없어요.`)) {
                onIssue(pending.map((p) => `${p.semester}|${p.studentId}`), date);
              }
            }}
          >
            {pending.length}명 발급
          </Button>
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-foreground">
        {pending.map((p) => `${p.studentName}(${p.studentId}, ${p.semester})`).join(" · ")}
      </p>
    </Card>
  );
}

function SettingsCard({ settings }: { settings: CertificateSettings }) {
  const [draft, setDraft] = useState<CertificateSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [nextSeq, setNextSeq] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => setDraft(settings), [settings]);
  const year = businessYearOf(todayKst());
  useEffect(() => {
    getNextCertificateSeq(year, settings.serialPrefix)
      .then(setNextSeq)
      .catch(() => setNextSeq(null));
  }, [year, settings.serialPrefix]);

  const anyMethod = Object.values(draft.verification).some(Boolean);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  function setMethod(key: keyof CertificateVerification, on: boolean) {
    setDraft((d) => ({ ...d, verification: { ...d.verification, [key]: on } }));
  }

  async function save() {
    if (!anyMethod) return setStatus({ tone: "error", text: "본인확인 방법을 하나 이상 골라주세요." });
    if (!/^[A-Z0-9]{1,10}$/.test(draft.serialPrefix)) {
      return setStatus({ tone: "error", text: "번호 접두어는 영문 대문자·숫자 1~10자로 입력해주세요." });
    }
    if (draft.serialPrefix !== settings.serialPrefix && !confirm(`앞으로 발급하는 번호가 ${year}-${draft.serialPrefix}-0001부터 새로 시작될 수 있어요. 바꿀까요?`)) return;
    setSaving(true);
    setStatus(null);
    try {
      await saveCertificateSettings(draft);
      setStatus({ tone: "ok", text: "저장했어요." });
    } catch {
      setStatus({ tone: "error", text: "저장하지 못했어요." });
    } finally {
      setSaving(false);
    }
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return setStatus({ tone: "error", text: "8MB 이하 이미지만 올릴 수 있어요." });
    if (!confirm("배경 양식을 교체할까요? 지금 양식과 같은 배치(1575×2228px, A4 세로)여야 글자가 제자리에 찍혀요.")) return;
    setUploading(true);
    setStatus(null);
    try {
      await uploadCertificateTemplate(file);
      setStatus({ tone: "ok", text: "양식을 교체했어요. 이수증 PDF로 확인해주세요." });
    } catch (err) {
      setStatus({ tone: "error", text: callableErrorMessage(err, "양식을 올리지 못했어요.") });
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className="mt-6">
      <h2 className="font-bold text-foreground">내려받기 설정</h2>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Toggle
            checked={draft.downloadEnabled}
            onChange={(v) => setDraft((d) => ({ ...d, downloadEnabled: v }))}
            label="학생 내려받기 허용"
            hint="끄면 모든 학생이 마이페이지에서 이수증을 받을 수 없어요(관리자 PDF는 그대로)."
          />
          <Toggle
            checked={draft.autoIssue}
            onChange={(v) => setDraft((d) => ({ ...d, autoIssue: v }))}
            label="지급완료 시 자동 발급"
            hint="지급 관리에서 중고급 이수 장학금을 지급완료하면 바로 다음 번호로 발급해요."
          />
          <div>
            <p className="text-sm font-semibold text-foreground">본인확인 방법 (고른 것을 모두 통과해야 받을 수 있어요)</p>
            <div className="mt-2 flex flex-col gap-2">
              {(Object.keys(VERIFICATION_LABELS) as (keyof CertificateVerification)[]).map((k) => (
                <label key={k} className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.verification[k]}
                    onChange={(e) => setMethod(k, e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span>
                    <span className="font-medium text-foreground">{VERIFICATION_LABELS[k].label}</span>
                    <span className="block text-[11px] text-muted">{VERIFICATION_LABELS[k].hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {!anyMethod && <p className="mt-1 text-xs text-danger">하나 이상 골라주세요.</p>}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-sm font-semibold text-foreground">학생 1명당 이수증 1건 내려받기 횟수</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Select
                value={draft.limit.period}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, limit: { ...d.limit, period: e.target.value as CertificateLimitPeriod } }))
                }
                className="w-auto py-2"
              >
                {(Object.keys(LIMIT_PERIOD_LABELS) as CertificateLimitPeriod[]).map((p) => (
                  <option key={p} value={p}>
                    {LIMIT_PERIOD_LABELS[p]}
                  </option>
                ))}
              </Select>
              {draft.limit.period !== "none" && (
                <>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={draft.limit.count}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, limit: { ...d.limit, count: Math.max(1, Math.min(100, Number(e.target.value) || 1)) } }))
                    }
                    className="w-20 py-2"
                  />
                  <span className="text-sm text-muted">회까지</span>
                </>
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted">
              하루·7일·30일은 지금부터 거꾸로 센 기간이에요. 학생별로 다시 열어주려면 목록에서 &ldquo;횟수 초기화&rdquo;를 쓰세요.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">번호 체계</p>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <span className="text-muted">{year}-</span>
              <Input
                value={draft.serialPrefix}
                onChange={(e) => setDraft((d) => ({ ...d, serialPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") }))}
                maxLength={10}
                className="w-28 py-2"
              />
              <span className="text-muted">-0000</span>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              다음 발급 번호: <b className="text-foreground">{nextSeq === null ? "-" : `${year}-${settings.serialPrefix}-${String(nextSeq).padStart(4, "0")}`}</b>{" "}
              (연도는 사업연도 3월~이듬해 2월 기준 — 1·2월 발급은 전년도 번호, 3월부터 0001)
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">배경 양식</p>
            <p className="mt-1 text-[11px] text-muted">
              {settings.templateUpdatedAt
                ? `등록됨 · ${new Date(settings.templateUpdatedAt).toLocaleString("ko-KR")}`
                : "등록되지 않음"}{" "}
              · 직인이 들어간 이미지라 서버 저장소에만 보관되고 누구도 직접 내려받을 수 없어요.
            </p>
            <label className="mt-2 inline-flex">
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="hidden"
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <span className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:border-primary">
                <Upload size={14} /> {uploading ? "올리는 중..." : "양식 교체"}
              </span>
            </label>
          </div>
        </div>
      </div>
      <div className="mt-5 flex items-center justify-end gap-3 border-t border-border pt-4">
        {status && <p className={cn("text-sm font-medium", status.tone === "ok" ? "text-success" : "text-danger")}>{status.text}</p>}
        <Button variant="outline" size="sm" disabled={!dirty || saving} onClick={() => setDraft(settings)}>
          되돌리기
        </Button>
        <Button size="sm" loading={saving} disabled={!dirty} onClick={save}>
          설정 저장
        </Button>
      </div>
    </Card>
  );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
      <span>
        <span className="text-sm font-semibold text-foreground">{label}</span>
        <span className="block text-[11px] text-muted">{hint}</span>
      </span>
    </label>
  );
}

function LogsCard({ logs, certBySerial }: { logs: CertificateDownloadLog[]; certBySerial: Map<string, Certificate> }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="mt-6 p-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 text-left font-bold text-foreground"
      >
        내려받기 기록 <span className="text-xs font-semibold text-muted">{open ? "접기" : `최근 ${logs.length}건 보기`}</span>
      </button>
      {open && (
        <div className="max-h-96 overflow-y-auto border-t border-border">
          {logs.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted">기록이 없어요.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-surface text-left text-muted">
                <tr>
                  <th className="px-4 py-2">시각</th>
                  <th className="px-2 py-2">번호</th>
                  <th className="px-2 py-2">학생</th>
                  <th className="px-2 py-2">받은 사람</th>
                  <th className="px-2 py-2">본인확인</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-4 py-2">{new Date(l.at).toLocaleString("ko-KR")}</td>
                    <td className="px-2 py-2">{l.serial}</td>
                    <td className="px-2 py-2">
                      {certBySerial.get(l.serial)?.name ?? ""} {l.studentId}
                    </td>
                    <td className="px-2 py-2">{l.actor === "admin" ? "관리자" : "학생 본인"}</td>
                    <td className="px-2 py-2 text-muted">{l.methods.map((m) => VERIFICATION_LABELS[m]?.label ?? m).join(", ") || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Card>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-foreground">{title}</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="text-muted hover:text-foreground">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function EditModal({
  cert,
  onClose,
  onSave,
}: {
  cert: Certificate;
  onClose: () => void;
  onSave: (patch: Partial<CertificateEditableFields & Pick<Certificate, "status" | "revokedReason">>) => Promise<void>;
}) {
  const [f, setF] = useState<CertificateEditableFields>({
    name: cert.name,
    department: cert.department,
    course: cert.course,
    completionTerm: cert.completionTerm,
    level: cert.level,
    issueDate: cert.issueDate,
  });
  const [revoked, setRevoked] = useState(cert.status === "취소");
  const [reason, setReason] = useState(cert.revokedReason ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!f.name.trim() || !f.department.trim() || !f.course.trim() || !f.completionTerm.trim() || !f.issueDate) {
      return setError("빈 칸 없이 입력해주세요.");
    }
    if (revoked && !reason.trim()) return setError("발급 취소 사유를 입력해주세요.");
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: f.name.trim(),
        department: f.department.trim(),
        course: f.course.trim(),
        completionTerm: f.completionTerm.trim(),
        level: f.level,
        issueDate: f.issueDate,
        status: revoked ? "취소" : "발급",
        revokedReason: revoked ? reason.trim() : "",
      });
    } catch {
      setError("저장하지 못했어요.");
      setSaving(false);
    }
  }

  const field = (key: keyof CertificateEditableFields, label: string, max: number) => (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted">{label}</label>
      <Input value={f[key]} maxLength={max} onChange={(e) => setF((p) => ({ ...p, [key]: e.target.value }))} className="py-2" />
    </div>
  );

  return (
    <ModalShell title={`${cert.serial} 수정`} onClose={onClose}>
      <p className="mb-3 text-xs text-muted">
        학번 {cert.studentId} · 번호와 학번은 바꿀 수 없어요. 고친 내용은 이후 내려받는 PDF부터 반영돼요.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("name", "성명", 30)}
        {field("department", "소속", 50)}
        {field("course", "과정명", 50)}
        {field("completionTerm", "이수연도", 30)}
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">이수수준</label>
          <Select value={f.level} onChange={(e) => setF((p) => ({ ...p, level: e.target.value as Certificate["level"] }))} className="py-2">
            <option value="중급">중급</option>
            <option value="고급">고급</option>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">발급일</label>
          <Input type="date" value={f.issueDate} onChange={(e) => setF((p) => ({ ...p, issueDate: e.target.value }))} className="py-2" />
        </div>
      </div>
      <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm font-semibold text-danger">
        <input type="checkbox" checked={revoked} onChange={(e) => setRevoked(e.target.checked)} className="h-4 w-4 accent-danger" />
        발급 취소 (학생 화면에서 사라지고 내려받을 수 없어요. 번호는 다시 쓰지 않아요)
      </label>
      {revoked && (
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="취소 사유" className="mt-2 py-2" />
      )}
      {error && <p className="mt-3 text-sm font-medium text-danger">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onClose}>
          닫기
        </Button>
        <Button size="sm" loading={saving} onClick={submit}>
          저장
        </Button>
      </div>
    </ModalShell>
  );
}

/** "학번 생년월일" 줄 목록을 읽는다. 구분자는 공백·탭·쉼표(엑셀에서 두 열을 복사해 붙여넣기). */
function parseBirthLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [studentId = "", ...rest] = line.split(/[\s,]+/);
      return { studentId, birthDate: rest.join("") };
    });
}

function BirthDateModal({ onClose, onSaved }: { onClose: () => void; onSaved: (text: string) => void }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entries = parseBirthLines(text);

  async function submit() {
    if (entries.length === 0) return setError("학번과 생년월일을 한 줄에 하나씩 붙여넣어 주세요.");
    setSaving(true);
    setError(null);
    try {
      const r = await setCertificateBirthDates(entries);
      if (r.invalid.length > 0) {
        setError(
          `${r.saved}건 저장 · 형식이 맞지 않아 빠진 ${r.invalid.length}건: ${r.invalid
            .slice(0, 10)
            .map((x) => `${x.studentId || "?"} ${x.birthDate || "?"}`)
            .join(", ")}`
        );
        setText(r.invalid.map((x) => `${x.studentId} ${x.birthDate}`).join("\n"));
      } else {
        onSaved(`생년월일 ${r.saved}건을 등록했어요.`);
      }
    } catch (err) {
      setError(callableErrorMessage(err, "저장하지 못했어요."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title="생년월일 등록" onClose={onClose}>
      <p className="text-sm text-muted">
        본인확인 방법에 &ldquo;생년월일&rdquo;을 쓸 때 대조할 값이에요. 원문은 저장하지 않고 서버 비밀키로 바꾼 값만 보관해서,
        관리자 화면에서도 다시 볼 수 없어요. 이미 등록된 학번은 새 값으로 바뀌어요.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        placeholder={"20244380 030415\n20234334 2004-01-23"}
        className="mt-3 w-full rounded-xl border border-border px-3.5 py-2.5 font-mono text-sm outline-none focus:border-primary"
      />
      <p className="mt-1 text-[11px] text-muted">
        한 줄에 &ldquo;학번 생년월일&rdquo; (엑셀 두 열 복사 가능 · 030415, 20030415, 2003-04-15 모두 가능) · {entries.length}줄
      </p>
      {error && <p className="mt-2 text-sm font-medium text-danger">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onClose}>
          닫기
        </Button>
        <Button size="sm" loading={saving} disabled={entries.length === 0} onClick={submit}>
          {entries.length}건 등록
        </Button>
      </div>
    </ModalShell>
  );
}
