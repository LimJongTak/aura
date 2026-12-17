"use client";

import { useState } from "react";
import { Landmark, type LucideIcon, Smartphone } from "lucide-react";
import { useStudentConsole } from "@/components/mypage/StudentConsoleData";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { saveBankAccount } from "@/lib/firestore/bankAccounts";
import { savePhoneNumber } from "@/lib/firestore/studentContacts";
import { cn } from "@/lib/utils/cn";
import type { StudentBankAccount, StudentContact } from "@/types/models";

/** 휴대전화·수령 계좌 등록 상태와 등록/수정 버튼. 데이터를 불러온 뒤에 그린다. */
export function PrivateInfoRows() {
  const { student, isPreview, data, setBankAccount, setContact } = useStudentConsole();
  const [modal, setModal] = useState<"phone" | "bank" | null>(null);
  const contact = data?.contact ?? null;
  const bankAccount = data?.bankAccount ?? null;

  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <InfoRow
          icon={Smartphone}
          label="휴대전화"
          value={contact?.phoneMasked ?? null}
          emptyText="등록되지 않았어요"
          actionLabel={contact ? "수정" : "등록"}
          onAction={() => setModal("phone")}
          disabled={isPreview}
        />
        <InfoRow
          icon={Landmark}
          label="수령 계좌"
          value={bankAccount ? `${bankAccount.bankName} ****${bankAccount.accountNumberLast4}` : null}
          emptyText="장학금을 받으려면 등록이 필요해요"
          actionLabel={bankAccount ? "수정" : "등록"}
          onAction={() => setModal("bank")}
          disabled={isPreview}
        />
      </div>

      {modal === "phone" && (
        <PhoneNumberModal
          studentId={student.studentId}
          current={contact}
          onClose={() => setModal(null)}
          onSaved={(next) => {
            setContact(next);
            setModal(null);
          }}
        />
      )}
      {modal === "bank" && (
        <BankAccountModal
          studentId={student.studentId}
          defaultHolder={student.name}
          current={bankAccount}
          onClose={() => setModal(null)}
          onSaved={(next) => {
            setBankAccount(next);
            setModal(null);
          }}
        />
      )}
    </>
  );
}

/** 휴대전화·수령 계좌처럼 "등록됨/미등록 + 등록·수정 버튼" 한 줄. 미등록이면 눈에 띄게 경고색으로. */
function InfoRow({
  icon: Icon,
  label,
  value,
  emptyText,
  actionLabel,
  onAction,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  value: string | null;
  emptyText: string;
  actionLabel: string;
  onAction: () => void;
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl px-3.5 py-2.5",
        value ? "bg-surface" : "bg-warning-light"
      )}
    >
      <Icon size={16} className={cn("shrink-0", value ? "text-muted" : "text-warning")} />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold text-muted">{label}</p>
        <p className={cn("truncate text-sm font-semibold", value ? "text-foreground" : "text-warning")}>
          {value ?? emptyText}
        </p>
      </div>
      <button
        type="button"
        onClick={onAction}
        disabled={disabled}
        className={cn(
          "shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
          value
            ? "border border-border bg-white text-foreground hover:border-primary hover:text-primary"
            : "bg-primary text-white hover:bg-primary-dark"
        )}
      >
        {actionLabel}
      </button>
    </div>
  );
}

function BankAccountModal({
  studentId,
  defaultHolder,
  current,
  onClose,
  onSaved,
}: {
  studentId: string;
  defaultHolder: string;
  current: StudentBankAccount | null;
  onClose: () => void;
  onSaved: (next: StudentBankAccount) => void;
}) {
  const [bankName, setBankName] = useState(current?.bankName ?? "");
  const [accountHolder, setAccountHolder] = useState(current?.accountHolder ?? defaultHolder);
  const [accountNumber, setAccountNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const digits = accountNumber.replace(/[^0-9]/g, "");
    if (!bankName.trim()) {
      setError("은행명을 입력해주세요.");
      return;
    }
    if (!accountHolder.trim()) {
      setError("예금주명을 입력해주세요.");
      return;
    }
    if (digits.length < 8 || digits.length > 20) {
      setError("계좌번호는 숫자 8~20자리로 입력해주세요.");
      return;
    }
    setSubmitting(true);
    try {
      const { last4 } = await saveBankAccount({
        bankName: bankName.trim(),
        accountHolder: accountHolder.trim(),
        accountNumber: digits,
      });
      onSaved({
        studentId,
        bankName: bankName.trim(),
        accountHolder: accountHolder.trim(),
        accountNumberLast4: last4,
        updatedAt: Date.now(),
      });
    } catch {
      setError("저장 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-foreground">장학금 수령 계좌 등록</h3>
        <p className="mt-1 text-xs text-muted">
          마일리지·중고급 이수 장학금 지급에 쓰일 계좌입니다. 계좌번호는 암호화되어 저장되며,
          등록 후에는 마지막 4자리만 다시 확인할 수 있습니다.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">은행명</label>
            <Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="예: KB국민은행" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">예금주</label>
            <Input value={accountHolder} onChange={(e) => setAccountHolder(e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">계좌번호 (숫자만)</label>
            <Input
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              inputMode="numeric"
              placeholder={current ? `등록된 계좌: ****${current.accountNumberLast4} (수정하려면 새로 입력)` : "계좌번호를 입력해주세요"}
            />
            {current && (
              <p className="mt-1 text-[11px] text-muted">
                보안을 위해 이전 계좌번호는 다시 표시되지 않습니다 — 변경하지 않더라도 계좌번호를 처음부터 다시
                입력해주세요.
              </p>
            )}
          </div>
          {error && <p className="text-sm font-medium text-danger">{error}</p>}
          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              취소
            </Button>
            <Button type="submit" size="sm" loading={submitting}>
              저장
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function PhoneNumberModal({
  studentId,
  current,
  onClose,
  onSaved,
}: {
  studentId: string;
  current: StudentContact | null;
  onClose: () => void;
  onSaved: (next: StudentContact) => void;
}) {
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const digits = phone.replace(/[^0-9]/g, "");
    if (!/^01[016789]\d{7,8}$/.test(digits)) {
      setError("휴대전화번호를 올바르게 입력해주세요. (예: 01012345678)");
      return;
    }
    setSubmitting(true);
    try {
      const { phoneMasked } = await savePhoneNumber(digits);
      onSaved({ studentId, phoneMasked, updatedAt: Date.now() });
    } catch {
      setError("저장 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-foreground">휴대전화번호 등록</h3>
        <p className="mt-1 text-xs text-muted">
          장학금 지급·프로그램 운영 관련 안내 연락에 쓰입니다. 전화번호는 암호화되어 저장되며, 등록 후에는
          가운데 자리가 가려진 형태로만 다시 확인할 수 있습니다.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">휴대전화번호 (숫자만)</label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="numeric"
              autoComplete="tel"
              placeholder={current ? `등록된 번호: ${current.phoneMasked} (수정하려면 새로 입력)` : "예: 01012345678"}
            />
            {current && (
              <p className="mt-1 text-[11px] text-muted">
                보안을 위해 이전 번호는 다시 표시되지 않습니다 — 변경하려면 번호를 처음부터 다시 입력해주세요.
              </p>
            )}
          </div>
          {error && <p className="text-sm font-medium text-danger">{error}</p>}
          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              취소
            </Button>
            <Button type="submit" size="sm" loading={submitting}>
              저장
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
