"use client";

import { useEffect, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { ConsoleNavLink, CountDot, type ConsoleNavGroupData } from "@/components/console/parts";
import { cn } from "@/lib/utils/cn";

/** 메뉴 패널을 접어 뒀는지 — storageKey로 이 브라우저에 기억한다.
 *  콘솔 틀은 로그인 확인이 끝난 뒤 브라우저에서만 그려지므로 저장값을 바로 읽어도 된다. */
export function useNavCollapsed(storageKey: string) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(storageKey, next ? "1" : "0");
    } catch {
      // 저장 못 해도(사생활 보호 모드 등) 이번 화면에서는 그대로 동작한다.
    }
  }
  return { collapsed, toggle };
}

/** PC 메뉴(관리자·학생 콘솔 공용): 왼쪽 어두운 줄에서 카테고리를 고르면 옆 패널에 그 카테고리의 메뉴만 보인다.
 *  - 카테고리를 눌러도 화면은 이동하지 않는다(작성 중인 내용을 잃지 않게) — 메뉴를 눌러야 이동한다.
 *  - 패널을 접어 두면 카테고리를 눌렀을 때만 패널이 내용 위로 잠깐 뜬다. */
export function ConsoleSideNav({
  groups,
  pathname,
  collapsed,
  onToggleCollapsed,
  className,
}: {
  groups: ConsoleNavGroupData[];
  pathname: string;
  collapsed: boolean;
  /** 주면 카테고리 줄 맨 아래에 접기/펼치기 버튼을 둔다. */
  onToggleCollapsed?: () => void;
  /** 상단 바 높이에 맞춘 위치·높이 (예: "top-14 h-[calc(100dvh-3.5rem)]") */
  className: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const activeId = groups.find((g) => g.items.some((i) => i.active))?.id ?? null;
  // 다른 화면으로 이동하면 고른 카테고리는 자동으로 무효가 되어, 패널이 늘 현재 화면의 카테고리로 돌아온다.
  const [picked, setPicked] = useState<{ pathname: string; id: string } | null>(null);
  const pickedId = picked?.pathname === pathname ? picked.id : null;
  const shown = groups.find((g) => g.id === (pickedId ?? activeId)) ?? groups[0];
  const flyoutOpen = collapsed && pickedId !== null;
  const panelVisible = !collapsed || flyoutOpen;

  useEffect(() => {
    if (!flyoutOpen) return;
    function onPointer(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setPicked(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPicked(null);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [flyoutOpen]);

  return (
    <div ref={ref} className={cn("sticky z-30 hidden shrink-0 self-start lg:flex", className)}>
      <nav aria-label="메뉴 카테고리" className="flex w-[88px] flex-col gap-1 overflow-y-auto bg-foreground p-1.5">
        {groups.map((group) => {
          const Icon = group.icon;
          const current = group.id === activeId;
          const selected = panelVisible && group.id === shown.id;
          const count = group.items.reduce((sum, i) => sum + (i.count ?? 0), 0);
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => setPicked(flyoutOpen && selected ? null : { pathname, id: group.id })}
              aria-expanded={selected}
              aria-controls="console-nav-panel"
              className={cn(
                "relative flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2.5 text-[11px] font-semibold leading-tight transition",
                current
                  ? "bg-primary text-white"
                  : selected
                    ? "bg-white/15 text-white"
                    : "text-white/70 hover:bg-white/10 hover:text-white"
              )}
            >
              {Icon && <Icon size={19} />}
              <span className="whitespace-nowrap">{group.label}</span>
              <CountDot count={count} className="absolute right-2 top-1 h-4 min-w-4 px-1 text-[10px]" />
            </button>
          );
        })}
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={() => {
              setPicked(null);
              onToggleCollapsed();
            }}
            className="mt-auto flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2.5 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            {collapsed ? "펼치기" : "접기"}
          </button>
        )}
      </nav>
      {panelVisible && (
        <nav
          id="console-nav-panel"
          aria-label={`${shown.label} 메뉴`}
          className={cn(
            "w-52 overflow-y-auto border-r border-border bg-white px-2.5 py-4",
            collapsed && "absolute left-full top-0 h-full shadow-xl"
          )}
        >
          <p className="px-3 pb-2.5 text-sm font-extrabold text-foreground">{shown.label}</p>
          <div className="flex flex-col gap-0.5">
            {shown.items.map((item) => (
              <ConsoleNavLink key={item.href} item={item} onNavigate={() => setPicked(null)} />
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
