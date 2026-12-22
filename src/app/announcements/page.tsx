"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Eye, Megaphone, Paperclip, Search } from "lucide-react";
import { announcementPreview, isNewAnnouncement, subscribeAnnouncements } from "@/lib/firestore/announcements";
import type { Announcement } from "@/types/models";
import { Input } from "@/components/ui/Input";
import { BoardListSkeleton } from "@/components/ui/Skeleton";
import { visiblePages } from "@/components/admin/Pagination";
import { cn } from "@/lib/utils/cn";

const PAGE_SIZE = 10;

const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/\.$/, "");

export default function AnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[] | null>(null);
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const unsub = subscribeAnnouncements(setAnnouncements);
    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    if (!announcements) return [];
    const kw = keyword.trim().toLowerCase();
    if (!kw) return announcements;
    return announcements.filter((a) => a.title.toLowerCase().includes(kw) || a.content.toLowerCase().includes(kw));
  }, [announcements, keyword]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-2xl font-extrabold text-foreground sm:text-3xl">공지사항</h1>
      <p className="mt-2 text-sm text-muted">AURA 마일리지 관련 안내 및 소식을 확인하세요.</p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          전체 <span className="font-bold text-foreground">{announcements ? filtered.length : "-"}</span>건
        </p>
        <div className="relative w-full sm:w-64">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setPage(1);
            }}
            placeholder="제목·내용 검색"
            aria-label="공지사항 검색"
            className="rounded-full py-2 pl-9"
          />
        </div>
      </div>

      <div className="mt-4 border-t-2 border-primary">
        {announcements === null && <BoardListSkeleton rows={PAGE_SIZE} />}

        {announcements !== null && filtered.length === 0 && (
          <div className="flex flex-col items-center gap-2 border-b border-border py-16 text-center text-sm text-muted">
            <Megaphone size={22} />
            {announcements.length === 0 ? "등록된 공지사항이 없어요." : "검색 결과가 없어요."}
          </div>
        )}

        <ul>
          {pageItems.map((a, i) => {
            const number = filtered.length - ((currentPage - 1) * PAGE_SIZE + i);
            return (
              <li key={a.id} className="border-b border-border">
                <Link
                  href={`/announcements/${a.id}`}
                  className="group flex items-center gap-4 px-2 py-4 transition hover:bg-surface/60 sm:px-4"
                >
                  <span className="hidden w-10 shrink-0 text-center text-sm text-muted sm:block">{number}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {isNewAnnouncement(a) && (
                        <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold leading-none text-white">
                          NEW
                        </span>
                      )}
                      <p className="truncate font-semibold text-foreground group-hover:text-primary">{a.title}</p>
                      {a.attachments.length > 0 && (
                        <Paperclip size={13} className="shrink-0 text-muted" aria-label="첨부파일 있음" />
                      )}
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-muted">{announcementPreview(a.content)}</p>
                    {/* 모바일: 날짜·조회수를 제목 아래에 */}
                    <p className="mt-1.5 flex items-center gap-2 text-xs text-muted sm:hidden">
                      <span>{formatDate(a.createdAt)}</span>
                      <span aria-hidden>·</span>
                      <span className="flex items-center gap-1">
                        <Eye size={12} /> {a.viewCount.toLocaleString("ko-KR")}
                      </span>
                    </p>
                  </div>
                  <span className="hidden w-24 shrink-0 text-center text-xs text-muted sm:block">
                    {formatDate(a.createdAt)}
                  </span>
                  <span className="hidden w-16 shrink-0 items-center justify-center gap-1 text-xs text-muted sm:flex">
                    <Eye size={12} /> {a.viewCount.toLocaleString("ko-KR")}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-border transition group-hover:text-primary" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-1">
          {visiblePages(currentPage, totalPages).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPage(n)}
              aria-current={n === currentPage ? "page" : undefined}
              className={cn(
                "h-8 w-8 rounded-full text-xs font-semibold transition",
                n === currentPage ? "bg-primary text-white" : "text-muted hover:bg-surface"
              )}
            >
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
