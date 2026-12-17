"use client";

import { useEffect, useState } from "react";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { Download, FileBadge, Lock } from "lucide-react";
import { auth } from "@/lib/firebase/client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { callableErrorMessage } from "@/components/auth/PasswordUi";
import {
  LIMIT_PERIOD_LABELS,
  downloadMyCertificate,
  listMyCertificates,
  requestCertificateEmailCode,
  type MyCertificate,
  type MyCertificatesInfo,
} from "@/lib/firestore/certificates";

function formatIssueDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${y}.${m}.${d}`;
}

function limitText(info: MyCertificatesInfo, c: MyCertificate) {
  if (c.remaining === null) return null;
  const period = info.limit.period === "total" ? "전체" : LIMIT_PERIOD_LABELS[info.limit.period];
  if (c.remaining > 0) return `${period} ${info.limit.count}회 중 ${c.remaining}회 남음`;
  return c.nextAvailableAt
    ? `횟수를 모두 사용했어요 · ${new Date(c.nextAvailableAt).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}부터 다시 받을 수 있어요`
    : "내려받기 횟수를 모두 사용했어요. 사업단에 문의해주세요.";
}

/** 마이페이지 "중고급 이수 현황" 화면의 이수증 목록 — 발급된 이수증이 있을 때만 보인다. */
export function MyCertificatesSection() {
  const [info, setInfo] = useState<MyCertificatesInfo | null>(null);
  const [target, setTarget] = useState<MyCertificate | null>(null);

  function reload() {
    listMyCertificates()
      .then(setInfo)
      .catch(() => setInfo(null));
  }

  useEffect(reload, []);

  if (!info || info.certificates.length === 0) return null;

  return (
    <section>
      <h3 className="font-bold text-foreground">
        이수증 <span className="ml-1.5 text-sm font-semibold text-muted">{info.certificates.length}</span>
      </h3>
      {!info.downloadEnabled && (
        <p className="mt-2 rounded-xl bg-surface px-3 py-2 text-xs text-muted">
          지금은 이수증 내려받기가 열려 있지 않아요. 열리면 이곳에서 바로 받을 수 있어요.
        </p>
      )}
      <div className="mt-3 flex flex-col gap-3">
        {info.certificates.map((c) => {
          const limit = limitText(info, c);
          const exhausted = c.remaining === 0;
          return (
            <Card key={c.serial} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                  <FileBadge size={20} />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">
                    {c.course} · {c.level}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    제 {c.serial} 호 · {c.completionTerm} · 발급일 {formatIssueDate(c.issueDate)}
                  </p>
                  {limit && <p className={`mt-1 text-[11px] ${exhausted ? "text-danger" : "text-muted"}`}>{limit}</p>}
                  {c.downloadBlocked && (
                    <p className="mt-1 text-[11px] text-danger">내려받기가 제한된 이수증이에요. 사업단에 문의해주세요.</p>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                className="shrink-0"
                disabled={!info.downloadEnabled || c.downloadBlocked || exhausted}
                onClick={() => setTarget(c)}
              >
                <Download size={15} /> PDF 내려받기
              </Button>
            </Card>
          );
        })}
      </div>
      {target && (
        <DownloadModal
          info={info}
          certificate={target}
          onClose={() => setTarget(null)}
          onDone={() => {
            setTarget(null);
            reload();
          }}
        />
      )}
    </section>
  );
}

function DownloadModal({
  info,
  certificate,
  onClose,
  onDone,
}: {
  info: MyCertificatesInfo;
  certificate: MyCertificate;
  onClose: () => void;
  onDone: () => void;
}) {
  const v = info.verification;
  const [password, setPassword] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [phoneLast4, setPhoneLast4] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 등록이 안 돼 있어 통과할 수 없는 항목은 미리 알려준다.
  const blockers = [
    v.phoneLast4 && !info.hasPhone ? "휴대전화번호가 등록되어 있지 않아요. “내 정보”에서 먼저 등록해주세요." : null,
    v.birthDate && !info.hasBirthDate ? "생년월일이 등록되어 있지 않아요. 사업단(061-750-5396)에 문의해주세요." : null,
  ].filter((x): x is string => !!x);

  async function sendCode() {
    setError(null);
    setSending(true);
    try {
      setCodeSentTo(await requestCertificateEmailCode());
    } catch (err) {
      setError(callableErrorMessage(err, "인증번호를 보내지 못했어요. 잠시 후 다시 시도해주세요."));
    } finally {
      setSending(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (v.emailCode && !/^\d{6}$/.test(emailCode.trim())) return setError("메일로 받은 인증번호 6자리를 입력해주세요.");
    if (v.phoneLast4 && !/^\d{4}$/.test(phoneLast4)) return setError("휴대전화번호 뒤 4자리를 입력해주세요.");
    if (v.birthDate && birthDate.replace(/\D/g, "").length !== 6) return setError("생년월일 6자리를 입력해주세요. (예: 030415)");
    setBusy(true);
    try {
      if (v.password) {
        const user = auth.currentUser;
        if (!user?.email) throw new Error("no-user");
        try {
          await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
        } catch {
          setError("비밀번호가 올바르지 않아요.");
          return;
        }
        // 서버는 토큰의 로그인 시각(auth_time)으로 방금 비밀번호를 확인했는지 본다.
        await user.getIdToken(true);
      }
      await downloadMyCertificate({
        serial: certificate.serial,
        emailCode: v.emailCode ? emailCode.trim() : undefined,
        phoneLast4: v.phoneLast4 ? phoneLast4 : undefined,
        birthDate: v.birthDate ? birthDate : undefined,
      });
      onDone();
    } catch (err) {
      setError(callableErrorMessage(err, "내려받지 못했어요. 잠시 후 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <h3 className="flex items-center gap-1.5 font-bold text-foreground">
          <Lock size={16} className="text-primary" /> 본인확인 후 내려받기
        </h3>
        <p className="mt-1 text-xs text-muted">
          제 {certificate.serial} 호 · {certificate.course} {certificate.level}. 이수증은 개인 증명서라 본인확인을 거쳐서만 받을
          수 있고, 내려받은 기록이 남아요.
        </p>
        {blockers.length > 0 ? (
          <div className="mt-4 flex flex-col gap-2">
            {blockers.map((b) => (
              <p key={b} className="rounded-xl bg-danger-light px-3 py-2 text-sm text-danger">
                {b}
              </p>
            ))}
            <div className="mt-2 flex justify-end">
              <Button variant="outline" size="sm" onClick={onClose}>
                닫기
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
            {v.password && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-muted">로그인 비밀번호</label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
            )}
            {v.emailCode && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-muted">
                  학교 메일 인증번호 {info.emailMasked && <span className="font-normal">({info.emailMasked})</span>}
                </label>
                <div className="flex gap-2">
                  <Input
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6자리"
                  />
                  <Button type="button" variant="outline" size="sm" className="shrink-0" loading={sending} onClick={sendCode}>
                    {codeSentTo ? "다시 받기" : "인증번호 받기"}
                  </Button>
                </div>
                {codeSentTo && <p className="mt-1 text-[11px] text-muted">{codeSentTo}로 보냈어요. 10분 안에 입력해주세요.</p>}
              </div>
            )}
            {v.phoneLast4 && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-muted">휴대전화번호 뒤 4자리</label>
                <Input
                  value={phoneLast4}
                  onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  inputMode="numeric"
                  placeholder="예: 5678"
                />
              </div>
            )}
            {v.birthDate && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-muted">생년월일 6자리</label>
                <Input
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  placeholder="예: 030415"
                />
              </div>
            )}
            {error && <p className="text-sm font-medium text-danger">{error}</p>}
            <div className="mt-1 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                취소
              </Button>
              <Button type="submit" size="sm" loading={busy}>
                <Download size={14} /> 내려받기
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
