"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, type LucideIcon, Search, UserRound } from "lucide-react";
import type { AdminNavCategory } from "@/lib/admin/nav";
import { useBodyScrollLock } from "@/components/console/useBodyScrollLock";
import { cn } from "@/lib/utils/cn";

interface Entry {
  href: string;
  label: string;
  description: string;
  category: string;
  icon: LucideIcon;
}

/** 띄어쓰기를 다르게 쳐도("이수증관리") 찾을 수 있게 공백을 없애고 비교한다. */
const normalize = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 메뉴 검색창(Ctrl+K). 메뉴 이름·설명·관련 단어로 찾고, 학번을 치면 그 학생 상세 화면으로 바로 간다. */
export function AdminCommandPalette({ nav, onClose }: { nav: AdminNavCategory[]; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useBodyScrollLock(true);

  // 닫으면 열기 전에 쓰던 자리로 포커스를 돌려준다.
  useEffect(() => {
    const previous = document.activeElement;
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const q = normalize(query);
    const menus = nav.flatMap((c) =>
      c.items
        .filter((i) => !q || normalize(`${i.label} ${c.label} ${i.description} ${i.keywords ?? ""}`).includes(q))
        .map((i) => ({ href: i.href, label: i.label, description: i.description, category: c.label, icon: i.icon }))
    );
    if (!q) return menus;
    // 이름에 검색어가 든 메뉴를 설명·관련 단어로만 걸린 메뉴보다 위에 둔다.
    menus.sort((a, b) => Number(normalize(b.label).includes(q)) - Number(normalize(a.label).includes(q)));
    if (/^\d{6,10}$/.test(q)) {
      menus.unshift({
        href: `/admin/students/${q}`,
        label: `학번 ${q}`,
        description: "학생 상세 화면 열기",
        category: "학생",
        icon: UserRound,
      });
    }
    return menus;
  }, [nav, query]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  function go(entry: Entry | undefined) {
    if (!entry) return;
    onClose();
    router.push(entry.href);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    // 한글 조합 중의 Enter·방향키는 글자를 확정하는 데 쓰이므로 무시한다.
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (entries.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setCursor((c) => (c + step + entries.length) % entries.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(entries[cursor]);
    } else if (e.key === "Tab") {
      e.preventDefault(); // 포커스가 뒤 화면으로 빠지지 않게 검색칸에 둔다.
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 sm:pt-[12vh]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="메뉴 검색"
        className="flex max-h-[70dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4">
          <Search size={18} className="shrink-0 text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="admin-palette-list"
            aria-activedescendant={entries[cursor] ? `admin-palette-${cursor}` : undefined}
            aria-label="메뉴 이름이나 학번"
            placeholder="메뉴 이름이나 학번을 입력하세요"
            className="h-13 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted sm:text-sm"
          />
          <button
            type="button"
            tabIndex={-1}
            onClick={onClose}
            className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[11px] font-semibold text-muted hover:text-foreground"
          >
            닫기
          </button>
        </div>
        <div ref={listRef} id="admin-palette-list" role="listbox" aria-label="검색 결과" className="overflow-y-auto p-2">
          {entries.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted">
              맞는 메뉴가 없어요. 다른 단어로 찾거나 학번을 숫자로 입력해 보세요.
            </p>
          )}
          {entries.map((entry, i) => {
            const Icon = entry.icon;
            const selected = i === cursor;
            return (
              <button
                key={entry.href}
                id={`admin-palette-${i}`}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={-1}
                onMouseMove={() => setCursor(i)}
                onClick={() => go(entry)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left",
                  selected && "bg-primary-light"
                )}
              >
                <Icon size={17} className={cn("shrink-0", selected ? "text-primary" : "text-muted")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-foreground">{entry.label}</span>
                  <span className="block truncate text-xs text-muted">{entry.description}</span>
                </span>
                <span className="shrink-0 text-xs text-muted">{entry.category}</span>
                <CornerDownLeft size={14} className={cn("shrink-0 text-primary", !selected && "invisible")} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
