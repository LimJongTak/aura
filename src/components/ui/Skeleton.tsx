import { cn } from "@/lib/utils/cn";

/* 스켈레톤 UI — 데이터를 불러오는 동안 글·이미지가 들어갈 자리를 먼저 보여준다.
 * 실제 화면과 같은 틀(여백·줄 높이)을 써서, 내용이 들어와도 화면이 덜컹이지 않게 한다.
 * 움직임을 줄이도록 설정한 사용자에게는 깜빡임 없이 회색 틀만 보인다. */

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("rounded-md bg-border/60 motion-safe:animate-pulse", className)} />;
}

/** 스크린리더에는 "불러오는 중"으로 읽히고, 화면에는 틀만 보이는 감싸개. */
export function SkeletonRegion({
  className,
  label = "불러오는 중",
  children,
}: {
  className?: string;
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** 여러 줄 글 — 마지막 줄은 짧게 끝난다. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-3.5", i === lines - 1 && lines > 1 ? "w-3/5" : "w-full")} />
      ))}
    </div>
  );
}

// 줄마다 폭을 조금씩 달리해 실제 글 목록처럼 보이게 한다 (렌더마다 바뀌지 않게 고정값).
const TITLE_WIDTHS = ["w-3/5", "w-2/3", "w-1/2", "w-3/4", "w-2/5", "w-7/12"];
const SUB_WIDTHS = ["w-4/5", "w-3/5", "w-2/3", "w-1/2", "w-3/4", "w-5/6"];

/** 게시판 목록(공지사항 등) — 번호 / 제목+미리보기 / 날짜 / 조회수 줄. */
export function BoardListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <SkeletonRegion>
      <ul>
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-center gap-4 border-b border-border px-2 py-4 sm:px-4">
            <Skeleton className="hidden h-3.5 w-6 shrink-0 sm:mx-2 sm:block" />
            <div className="min-w-0 flex-1">
              <Skeleton className={cn("h-4", TITLE_WIDTHS[i % TITLE_WIDTHS.length])} />
              <Skeleton className={cn("mt-2 h-3", SUB_WIDTHS[i % SUB_WIDTHS.length])} />
            </div>
            <Skeleton className="hidden h-3 w-20 shrink-0 sm:block" />
            <Skeleton className="hidden h-3 w-10 shrink-0 sm:block" />
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  );
}

/** 글 상세(공지사항) — 제목·정보 줄·이미지 자리·본문. */
export function ArticleSkeleton() {
  return (
    <SkeletonRegion className="mt-3">
      <div className="border-b border-border pb-5">
        <Skeleton className="h-7 w-3/4" />
        <div className="mt-4 flex gap-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-16" />
        </div>
      </div>
      <div className="py-8">
        <Skeleton className="mx-auto mb-6 aspect-[4/3] w-full max-w-lg rounded-lg" />
        <Skeleton className="mb-3 h-4 w-28" />
        <SkeletonText lines={4} />
        <Skeleton className="mb-3 mt-7 h-4 w-24" />
        <SkeletonText lines={3} />
      </div>
    </SkeletonRegion>
  );
}

/** 표 목록 — 머리글 1줄 + rows줄. 열 폭은 cols 개수만큼 고르게. */
export function TableSkeleton({ rows = 6, cols = 5, className }: { rows?: number; cols?: number; className?: string }) {
  return (
    <SkeletonRegion className={cn("w-full", className)}>
      <div className="flex gap-4 border-b border-border bg-surface px-4 py-3">
        {Array.from({ length: cols }, (_, c) => (
          <Skeleton key={c} className={cn("h-3", c === 1 ? "flex-[2]" : "flex-1")} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4 border-b border-border/70 px-4 py-4">
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton
              key={c}
              className={cn("h-3.5", c === 1 ? "flex-[2]" : "flex-1", (r + c) % 3 === 0 && "max-w-[70%]")}
            />
          ))}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** 프로그램 목록 — 데스크톱은 표, 모바일은 카드. */
export function ProgramListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <SkeletonRegion>
      <div className="mt-4 hidden border-t-2 border-primary md:block">
        <div className="flex items-center gap-3 border-b border-border bg-surface px-3 py-3.5">
          <Skeleton className="h-3 w-8" />
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-3 flex-1" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-8" />
        </div>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-border px-3 py-5">
            <Skeleton className="h-3.5 w-8" />
            <Skeleton className="h-3.5 w-10" />
            <div className="flex-1">
              <Skeleton className={cn("h-4", TITLE_WIDTHS[i % TITLE_WIDTHS.length])} />
            </div>
            <div className="flex w-28 flex-col gap-1.5">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-6 w-12 rounded-full" />
            <Skeleton className="h-3 w-8" />
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-3 md:hidden">
        {Array.from({ length: Math.min(rows, 4) }, (_, i) => (
          <div key={i} className="rounded-2xl border border-border/70 bg-white p-4">
            <div className="flex gap-1.5">
              <Skeleton className="h-6 w-14 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <Skeleton className={cn("mt-3 h-4", TITLE_WIDTHS[i % TITLE_WIDTHS.length])} />
            <Skeleton className="mt-2 h-3 w-2/3" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** 프로그램 상세 — 제목 / 정보표 / 포스터·본문 / 회차표. */
export function ProgramDetailSkeleton() {
  const infoRow = (key: number) => (
    <div key={key} className="flex border-b border-border">
      <div className="w-28 shrink-0 bg-surface px-3 py-3 sm:w-32">
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="flex-1 px-3 py-3">
        <Skeleton className={cn("h-3.5", key % 2 ? "w-1/3" : "w-1/2")} />
      </div>
    </div>
  );
  return (
    <SkeletonRegion className="mt-4">
      <div className="border-t-2 border-primary">
        <div className="flex items-center gap-2 border-b border-border px-1 py-4 sm:px-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2">{[0, 1, 2, 3].map(infoRow)}</div>
        <div className="border-b border-border px-1 py-6 sm:px-3">
          <Skeleton className="mx-auto mb-6 aspect-[3/4] w-full max-w-md rounded-lg" />
          <SkeletonText lines={4} />
        </div>
        {[4, 5, 6].map(infoRow)}
      </div>
      <Skeleton className="mt-10 h-5 w-20" />
      <div className="mt-3">
        <TableSkeleton rows={2} cols={6} />
      </div>
    </SkeletonRegion>
  );
}

/** 카드 여러 장(입력 폼·요약 카드 등). heights로 카드 높이를 정한다. */
export function CardStackSkeleton({ heights = ["h-28", "h-40", "h-64"] }: { heights?: string[] }) {
  return (
    <SkeletonRegion className="flex flex-col gap-3">
      {heights.map((h, i) => (
        <div key={i} className={cn("rounded-2xl border border-border/70 bg-white p-5", h)}>
          <Skeleton className="h-4 w-32" />
          <SkeletonText lines={2} className="mt-4" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** 선택 칩(트랙 버튼 등) 한 줄. */
export function ChipsSkeleton({ count = 4 }: { count?: number }) {
  const widths = ["w-24", "w-32", "w-20", "w-28", "w-24", "w-36"];
  return (
    <SkeletonRegion className="flex flex-wrap gap-2">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn("h-9 rounded-full", widths[i % widths.length])} />
      ))}
    </SkeletonRegion>
  );
}

/** 입력 폼 — 라벨 + 입력칸 몇 줄과 제출 버튼 자리. */
export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <SkeletonRegion className="flex flex-col gap-5">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i}>
          <Skeleton className="mb-2 h-3 w-20" />
          <Skeleton className={cn("w-full rounded-xl", i === fields - 1 ? "h-24" : "h-10")} />
        </div>
      ))}
      <Skeleton className="h-11 w-full rounded-xl" />
    </SkeletonRegion>
  );
}

/** 관리자 콘솔 전체(로그인·권한 확인 중) — 상단 바 / 왼쪽 메뉴 / 본문. */
export function AdminShellSkeleton() {
  return (
    <div className="console-shell">
      <div className="flex h-14 items-center gap-3 border-b border-border bg-white px-3">
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-5 w-28" />
        <Skeleton className="mx-auto hidden h-9 w-full max-w-md rounded-lg md:block" />
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <Skeleton className="hidden h-8 w-20 rounded-lg sm:block" />
          <Skeleton className="h-9 w-9 rounded-full" />
          <Skeleton className="h-9 w-9 rounded-full sm:w-16" />
        </div>
      </div>
      <div className="flex">
        <div className="hidden h-[calc(100dvh-3.5rem)] shrink-0 lg:flex" aria-hidden>
          <div className="flex w-[88px] flex-col gap-2 bg-foreground p-2.5">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex flex-col items-center gap-1.5 py-2">
                <div className="h-5 w-5 rounded-md bg-white/15 motion-safe:animate-pulse" />
                <div className="h-2.5 w-10 rounded bg-white/15 motion-safe:animate-pulse" />
              </div>
            ))}
          </div>
          <div className="flex w-52 flex-col gap-3 border-r border-border bg-white px-4 py-4">
            <Skeleton className="h-4 w-20" />
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className={cn("h-3.5", i % 2 ? "w-3/5" : "w-4/5")} />
            ))}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="mx-auto max-w-[1440px] px-4 pb-16 pt-4 sm:px-6 lg:pt-5">
            <Skeleton className="mb-4 h-3 w-36" />
            <ConsolePageSkeleton />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 관리자 콘솔 한 화면 — 제목 / 요약 카드 / 표. */
export function ConsolePageSkeleton() {
  return (
    <SkeletonRegion className="max-w-5xl">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="mt-2 h-3.5 w-80 max-w-full" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl border border-border/70 bg-white p-4">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-2 h-6 w-12" />
          </div>
        ))}
      </div>
      <div className="mt-6 overflow-hidden rounded-2xl border border-border/70 bg-white">
        <TableSkeleton rows={6} cols={5} />
      </div>
    </SkeletonRegion>
  );
}
