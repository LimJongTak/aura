import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils/cn";

// 마이페이지 콘솔 화면들이 함께 쓰는 작은 조각들.

export function StudentPageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight text-foreground">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** 데이터가 필요한 화면의 불러오는 중·실패 표시. */
export function ConsoleLoading({ error, onRetry }: { error: boolean; onRetry: () => void }) {
  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-white px-6 py-12 text-center">
        <p className="text-sm text-muted">내 정보를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.</p>
        <Button size="sm" variant="outline" onClick={onRetry}>
          다시 시도
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="불러오는 중">
      <div className="h-28 animate-pulse rounded-2xl bg-white" />
      <div className="h-40 animate-pulse rounded-2xl bg-white" />
      <div className="h-64 animate-pulse rounded-2xl bg-white" />
    </div>
  );
}

const MINI_STAT_TONE = {
  default: "text-foreground",
  warning: "text-warning",
  danger: "text-danger",
  success: "text-success",
} as const;

export function MiniStat({
  label,
  value,
  hint,
  tone = "default",
  href,
}: {
  label: string;
  value: number;
  hint?: string;
  tone?: keyof typeof MINI_STAT_TONE;
  href?: string;
}) {
  const className = "flex flex-col justify-center rounded-2xl border border-border/70 bg-white px-4 py-3.5";
  const body = (
    <>
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className={cn("mt-1 text-2xl font-extrabold", value > 0 ? MINI_STAT_TONE[tone] : "text-muted/60")}>
        {value}
        <span className="ml-0.5 text-xs font-bold text-muted">건</span>
      </p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className={cn(className, "transition hover:border-primary/50")}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export function SectionTitle({
  title,
  count,
  action,
}: {
  title: string;
  count?: number;
  action?: { href: string; label: string };
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-bold text-foreground">
        {title}
        {count !== undefined && <span className="ml-1.5 text-sm font-semibold text-muted">{count}</span>}
      </h2>
      {action && (
        <Link href={action.href} className="text-xs font-semibold text-primary hover:underline">
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function EmptyState({ text, href, linkLabel }: { text: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mt-3 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center">
      <p className="text-sm text-muted">{text}</p>
      {href && linkLabel && (
        <Link
          href={href}
          className="inline-flex items-center gap-1 rounded-xl bg-primary-light px-4 py-2 text-sm font-semibold text-primary-dark transition hover:bg-primary hover:text-white"
        >
          {linkLabel} <ChevronRight size={14} />
        </Link>
      )}
    </div>
  );
}

export function ReasonNote({ label, text }: { label: string; text: string }) {
  return (
    <p className="mt-2 rounded-xl bg-danger-light px-3 py-2 text-xs text-danger">
      <span className="font-semibold">{label}</span> · {text}
    </p>
  );
}

export function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-foreground">{value}</dd>
    </div>
  );
}
