"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp, ExternalLink, House, Inbox, Menu, PanelLeft, Search } from "lucide-react";
import { useAdminPendingCounts, type AdminPendingCounts } from "@/lib/auth/useAdminPendingCounts";
import {
  type AdminNavCategory,
  type AdminNavItem,
  findAdminNav,
  isNavItemActive,
  visibleAdminNav,
} from "@/lib/admin/nav";
import { AdminCommandPalette } from "@/components/admin/AdminCommandPalette";
import { MobileTableLabels } from "@/components/admin/MobileTableLabels";
import { ConsoleSideNav, useNavCollapsed } from "@/components/console/ConsoleSideNav";
import {
  CONSOLE_ICON_BUTTON,
  CONSOLE_MENU_ITEM,
  ConsoleAccountMenu,
  ConsoleBrand,
  ConsoleBreadcrumb,
  type ConsoleNavLinkData,
  ConsoleNavSheet,
  ConsolePlainShell,
  CountDot,
} from "@/components/console/parts";
import { cn } from "@/lib/utils/cn";

/** PC에서 메뉴 패널을 접어 뒀는지 — 이 브라우저에 기억한다. */
const PANEL_COLLAPSED_KEY = "aura-admin-nav-collapsed";

/** 로그인 안내·2단계 인증 등록처럼 메뉴를 쓸 수 없는 상태에서 보여주는 간단한 틀. */
export function AdminPlainShell({ children }: { children: React.ReactNode }) {
  return (
    <ConsolePlainShell brandHref="/admin" brandLabel="관리자 콘솔">
      {children}
    </ConsolePlainShell>
  );
}

function toLink(item: AdminNavItem, pathname: string, counts: AdminPendingCounts): ConsoleNavLinkData {
  return {
    href: item.href,
    label: item.label,
    icon: item.icon,
    active: isNavItemActive(pathname, item),
    count: item.badge ? counts[item.badge] : 0,
  };
}

/** 상세 화면에서는 메뉴 이름을 눌러 목록으로 돌아갈 수 있다. */
function breadcrumbTrail(nav: AdminNavCategory[], pathname: string) {
  const found = findAdminNav(nav, pathname);
  if (!found) return null;
  const { category, item } = found;
  const trail: { label: string; href?: string }[] = [{ label: category.label }, { label: item.label, href: item.href }];
  if (pathname !== item.href) {
    trail.push({ label: pathname.endsWith("/new") ? "새로 만들기" : pathname.endsWith("/edit") ? "수정" : "상세" });
  }
  return trail;
}

/** 관리자 콘솔 틀: 상단 바(검색·처리 대기·계정) + 카테고리 메뉴 + 내용. */
export function AdminShell({
  email,
  isSuper,
  children,
}: {
  email?: string | null;
  isSuper: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const nav = visibleAdminNav(isSuper);
  const counts = useAdminPendingCounts(true);
  const pending = counts.review + counts.registrations + counts.programs;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const trail = breadcrumbTrail(nav, pathname);
  const { collapsed, toggle: toggleCollapsed } = useNavCollapsed(PANEL_COLLAPSED_KEY);
  const groups = nav.map((c) => ({ ...c, items: c.items.map((item) => toLink(item, pathname, counts)) }));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // e.code로 봐야 한글 입력 상태에서도 Ctrl+K가 잡힌다.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === "KeyK") {
        e.preventDefault();
        setSheetOpen(false);
        setPaletteOpen((v) => !v);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="console-shell">
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-white px-3 sm:gap-3">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className={cn(CONSOLE_ICON_BUTTON, "relative lg:hidden")}
          aria-label="메뉴 열기"
        >
          <Menu size={20} />
          {pending > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-danger" />}
        </button>
        <button
          type="button"
          onClick={toggleCollapsed}
          className={cn(CONSOLE_ICON_BUTTON, "hidden lg:flex")}
          aria-pressed={collapsed}
          aria-label="메뉴 패널 접기"
          title={collapsed ? "메뉴 패널 펼치기" : "메뉴 패널 접기"}
        >
          <PanelLeft size={19} />
        </button>
        <ConsoleBrand href="/admin" label="관리자 콘솔" />

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="mx-auto hidden h-9 w-full max-w-md items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-muted transition hover:border-primary/50 md:flex"
        >
          <Search size={15} className="shrink-0" />
          <span className="flex-1 truncate text-left">메뉴 · 학번 검색</span>
          <kbd className="shrink-0 rounded border border-border bg-white px-1.5 py-0.5 font-sans text-[11px] font-semibold">Ctrl K</kbd>
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
          <button type="button" onClick={() => setPaletteOpen(true)} className={cn(CONSOLE_ICON_BUTTON, "md:hidden")} aria-label="메뉴 · 학번 검색">
            <Search size={18} />
          </button>
          <Link
            href="/admin"
            className={cn(
              "hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold transition hover:bg-surface sm:flex",
              pending > 0 ? "text-foreground" : "text-muted"
            )}
          >
            <Inbox size={17} className="text-muted" /> 처리 대기
            {pending > 0 ? <CountDot count={pending} /> : <span className="tabular-nums">0</span>}
          </Link>
          <Link href="/admin/help" className={cn(CONSOLE_ICON_BUTTON, "max-sm:hidden")} aria-label="사용법 안내" title="사용법 안내">
            <CircleHelp size={18} />
          </Link>
          <ConsoleAccountMenu
            initial={email?.[0] ?? "A"}
            name={email?.split("@")[0]}
            title={email}
            subtitle={isSuper ? "최고 관리자" : "관리자"}
            loginHref="/admin/login"
          >
            <a href="/" target="_blank" rel="noopener" className={CONSOLE_MENU_ITEM}>
              <ExternalLink size={15} className="text-muted" /> 학생 화면 보기
            </a>
          </ConsoleAccountMenu>
          {/* 메인 헤더의 "관리자" 버튼과 같은 자리 — 휴대폰에서는 아이콘만 보인다 */}
          <Link
            href="/"
            aria-label="메인"
            title="메인 화면으로"
            className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-primary text-sm font-semibold text-white transition hover:bg-primary-dark sm:w-auto sm:px-4"
          >
            <House size={17} className="sm:hidden" />
            <span className="hidden sm:inline">메인</span>
          </Link>
        </div>
      </header>

      <div className="flex">
        <ConsoleSideNav
          groups={groups}
          pathname={pathname}
          collapsed={collapsed}
          className="top-14 h-[calc(100dvh-3.5rem)]"
        />
        <div className="min-w-0 flex-1">
          <div className="console-content mx-auto max-w-[1440px] px-4 pb-16 pt-4 sm:px-6 lg:pt-5">
            {trail && <ConsoleBreadcrumb trail={trail} />}
            <MobileTableLabels>{children}</MobileTableLabels>
          </div>
        </div>
      </div>

      {sheetOpen && (
        <ConsoleNavSheet
          title="관리자 메뉴"
          groups={groups}
          onClose={() => setSheetOpen(false)}
        />
      )}
      {paletteOpen && <AdminCommandPalette nav={nav} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
