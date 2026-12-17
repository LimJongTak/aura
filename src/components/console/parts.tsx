"use client";

// 관리자 콘솔(AdminShell)과 학생 마이페이지 콘솔(StudentShell)이 함께 쓰는 부품.

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { ArrowUpRight, ChevronDown, ChevronRight, LogOut, type LucideIcon, X } from "lucide-react";
import { auth } from "@/lib/firebase/client";
import { useBodyScrollLock } from "@/components/console/useBodyScrollLock";
import { cn } from "@/lib/utils/cn";

export interface ConsoleNavLinkData {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  count?: number;
  /** 콘솔 밖 화면으로 나가는 메뉴 — 화살표를 붙여 알려준다. */
  leavesConsole?: boolean;
}

export interface ConsoleNavGroupData {
  id: string;
  label: string;
  icon?: LucideIcon;
  items: ConsoleNavLinkData[];
}

export const CONSOLE_ICON_BUTTON =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-foreground";

export const CONSOLE_MENU_ITEM =
  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-surface";

export function CountDot({ count, className, unit = "건" }: { count: number; className?: string; unit?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-bold tabular-nums text-white",
        className
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only">{unit}</span>
    </span>
  );
}

export function ConsoleBrand({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/scnu-logo.png" alt="" className="hidden h-7 w-auto sm:block" />
      <span className="whitespace-nowrap text-sm font-extrabold tracking-tight text-foreground">{label}</span>
    </Link>
  );
}

/** 로그인 안내처럼 메뉴를 쓸 수 없는 상태에서 보여주는 간단한 틀. */
export function ConsolePlainShell({
  brandHref,
  brandLabel,
  children,
}: {
  brandHref: string;
  brandLabel: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="flex h-14 items-center justify-between border-b border-border bg-white px-4">
        <ConsoleBrand href={brandHref} label={brandLabel} />
        <Link href="/" className="text-xs font-semibold text-muted hover:text-foreground">
          홈페이지로
        </Link>
      </header>
      {children}
    </>
  );
}

/** 상단 오른쪽 계정 메뉴. loginHref를 주면 로그아웃 버튼이 붙고, 로그아웃한 뒤 그 화면으로 간다. */
export function ConsoleAccountMenu({
  initial,
  name,
  title,
  subtitle,
  loginHref,
  children,
}: {
  initial: string;
  name?: string;
  title?: string | null;
  subtitle: string;
  loginHref?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="내 계정"
        className="flex h-9 items-center gap-1.5 rounded-lg px-1.5 transition hover:bg-surface"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold uppercase text-white">
          {initial}
        </span>
        <span className="hidden max-w-32 truncate text-sm font-semibold text-foreground xl:block">{name}</span>
        <ChevronDown size={14} className="hidden text-muted sm:block" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-60 rounded-xl border border-border bg-white p-1.5 shadow-lg">
          <div className="mb-1.5 border-b border-border px-3 pb-2.5 pt-1.5">
            <p className="truncate text-sm font-semibold text-foreground">{title}</p>
            <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
          </div>
          <div onClick={() => setOpen(false)}>{children}</div>
          {loginHref && (
            <button
              type="button"
              onClick={async () => {
                await signOut(auth);
                router.push(loginHref);
              }}
              className={cn(CONSOLE_MENU_ITEM, "hover:text-danger")}
            >
              <LogOut size={15} className="text-muted" /> 로그아웃
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ConsoleNavLink({
  item,
  onNavigate,
  large,
}: {
  item: ConsoleNavLinkData;
  onNavigate?: () => void;
  /** 휴대폰 메뉴용 — 손가락으로 누르기 좋게 키운다. */
  large?: boolean;
}) {
  const { href, label, icon: Icon, active, count = 0, leavesConsole } = item;
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition",
        large && "min-h-12 border",
        active
          ? "border-primary/30 bg-primary-light font-bold text-primary-dark"
          : "border-border font-medium text-foreground/80 hover:bg-surface hover:text-foreground"
      )}
    >
      <Icon size={16} className={cn("shrink-0", active ? "text-primary" : "text-muted")} />
      <span className="min-w-0 flex-1 break-keep leading-snug">{label}</span>
      <CountDot count={count} />
      {leavesConsole && <ArrowUpRight size={14} className="shrink-0 text-muted" />}
    </Link>
  );
}

/** 휴대폰·태블릿 메뉴: 묶음별로 나눈 전체 화면 시트. */
export function ConsoleNavSheet({
  title,
  groups,
  onClose,
  footer,
}: {
  title: string;
  groups: ConsoleNavGroupData[];
  onClose: () => void;
  footer?: React.ReactNode;
}) {
  useBodyScrollLock(true);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    // 시트를 연 채 창을 넓히면 시트는 숨고 스크롤만 잠기므로 닫는다.
    const wide = window.matchMedia("(min-width: 1024px)");
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", onClose);
    return () => {
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onClose);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
        <p className="text-base font-extrabold text-foreground">{title}</p>
        <button type="button" autoFocus onClick={onClose} className={CONSOLE_ICON_BUTTON} aria-label="메뉴 닫기">
          <X size={20} />
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 pb-8 pt-4">
        {groups.map((group) => {
          const Icon = group.icon;
          return (
            <section key={group.id}>
              <h2 className="flex items-center gap-1.5 pb-2 text-xs font-bold text-muted">
                {Icon && <Icon size={14} />} {group.label}
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {group.items.map((item) => (
                  <ConsoleNavLink key={item.href} item={item} onNavigate={onClose} large />
                ))}
              </div>
            </section>
          );
        })}
        {footer}
      </div>
    </div>
  );
}

/** 지금 화면의 위치(묶음 › 메뉴 › 상세). 마지막 칸이 현재 화면이다. */
export function ConsoleBreadcrumb({ trail }: { trail: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="현재 위치" className="mb-3 flex items-center gap-1 text-xs text-muted">
      {trail.map((step, i) => {
        const last = i === trail.length - 1;
        return (
          <Fragment key={i}>
            {i > 0 && <ChevronRight size={13} className="shrink-0" />}
            {last ? (
              <span aria-current="page" className="font-semibold text-foreground">
                {step.label}
              </span>
            ) : step.href ? (
              <Link href={step.href} className="hover:text-primary hover:underline">
                {step.label}
              </Link>
            ) : (
              <span>{step.label}</span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
