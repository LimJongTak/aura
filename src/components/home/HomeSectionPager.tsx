"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface HomePagerSection {
  id: string;
  label: string;
  /** 배경이 진한 섹션 — 점 표시·스크롤 안내를 흰색으로 바꾼다. */
  dark?: boolean;
}

/**
 * 메인 홈을 한 화면씩 넘겨 보게 한다 — 스크롤 한 번이면 다음 섹션의 맨 위로 맞춰진다(CSS scroll-snap).
 * 넓은 화면(globals.css의 html.home-snap 미디어 쿼리)에서만 켜지고, 휴대폰에서는 평소처럼 자유롭게 스크롤한다.
 *  - 왼쪽 점 표시: 지금 위치를 보여주고, 누르면 그 섹션으로 이동한다.
 *  - 아래 가운데 스크롤 안내: 다음 섹션이 있을 때만 보이고, 누르면 다음 섹션으로 이동한다.
 *  - 화면에 들어온 섹션에 data-inview를 달아 내용이 떠오르듯 나타나게 한다(.home-reveal).
 */
export function HomeSectionPager({ sections }: { sections: HomePagerSection[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const header = document.querySelector("header");
    const syncHeader = () => html.style.setProperty("--home-header-h", `${header?.offsetHeight ?? 64}px`);
    syncHeader();
    // 첫 화면은 바로 보이게 표시한 뒤 넘기기를 켠다.
    document.getElementById(sections[0]?.id ?? "")?.setAttribute("data-inview", "");
    html.classList.add("home-snap");
    window.addEventListener("resize", syncHeader);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute("data-inview", "");
          const i = sections.findIndex((s) => s.id === e.target.id);
          if (i >= 0) setActiveIndex(i);
        }
      },
      { rootMargin: "-45% 0px -45% 0px" }
    );
    for (const s of sections) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }

    // 맨 아래(푸터)까지 내려오면 스크롤 안내를 숨긴다.
    const onScroll = () => setAtEnd(window.innerHeight + window.scrollY >= html.scrollHeight - 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      html.classList.remove("home-snap");
      html.style.removeProperty("--home-header-h");
      window.removeEventListener("resize", syncHeader);
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, [sections]);

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  const dark = sections[activeIndex]?.dark ?? false;
  const next = sections[activeIndex + 1];

  return (
    <>
      <nav
        aria-label="홈 섹션 이동"
        // 태블릿: 오른쪽 가장자리에 작은 점만(휴대폰은 globals.css에서 숨김). 넓은 화면(xl): 왼쪽, 2xl부터 이름도.
        className="home-pager fixed right-2 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end gap-2.5 xl:left-5 xl:right-auto xl:items-start xl:gap-3"
      >
        {sections.map((s, i) => {
          const on = i === activeIndex;
          return (
            <button
              key={s.id}
              type="button"
              aria-label={s.label}
              aria-current={on ? "true" : undefined}
              onClick={() => go(s.id)}
              className="group flex items-center gap-2.5 p-1 xl:p-0"
            >
              <span
                className={cn(
                  "block rounded-full transition-all duration-300",
                  on ? "h-5 w-1.5 xl:h-6 xl:w-2" : "h-1.5 w-1.5 xl:h-2 xl:w-2",
                  dark
                    ? on
                      ? "bg-white"
                      : "bg-white/35 group-hover:bg-white/70"
                    : on
                      ? "bg-primary"
                      : "bg-border group-hover:bg-primary/50"
                )}
              />
              <span
                className={cn(
                  // 이름은 본문 옆 여백이 충분한 아주 넓은 화면(2xl)에서만 — 그보다 좁으면 본문과 겹친다.
                  "whitespace-nowrap text-[11px] font-bold tracking-wider transition-opacity max-2xl:hidden",
                  on ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                  dark ? "text-white" : on ? "text-primary" : "text-muted"
                )}
              >
                {s.label}
              </span>
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        aria-label={next ? `다음 섹션(${next.label})으로` : "아래로"}
        tabIndex={next && !atEnd ? 0 : -1}
        data-first={activeIndex === 0 ? "" : undefined}
        onClick={() => next && go(next.id)}
        className={cn(
          "home-scroll-hint fixed bottom-3 left-1/2 z-30 hidden -translate-x-1/2 scale-90 flex-col items-center gap-1 transition-opacity duration-300 sm:bottom-6 sm:scale-100",
          // 마지막 섹션(긴 점수표)에서는 표를 가리지 않게 숨긴다.
          atEnd || !next ? "pointer-events-none opacity-0" : "opacity-100",
          dark ? "text-white/85 hover:text-white" : "text-muted hover:text-primary"
        )}
      >
        <span className="text-[10px] font-bold tracking-[0.3em]">SCROLL</span>
        <span
          className={cn(
            "flex h-9 w-6 justify-center rounded-full border-2 pt-1.5",
            dark ? "border-white/60" : "border-current"
          )}
        >
          <span className="home-scroll-dot h-2 w-1 rounded-full bg-current" />
        </span>
        <ChevronDown size={16} className="home-scroll-chevron" />
      </button>
    </>
  );
}
