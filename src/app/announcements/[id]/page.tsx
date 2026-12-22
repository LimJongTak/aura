"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CalendarDays, ChevronDown, ChevronUp, Download, Eye, List, Paperclip } from "lucide-react";
import { ProgramContent } from "@/components/programs/ProgramContent";
import {
  getAnnouncement,
  listAnnouncements,
  recordAnnouncementViewOncePerSession,
} from "@/lib/firestore/announcements";
import type { Announcement } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { ArticleSkeleton } from "@/components/ui/Skeleton";

const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/\.$/, "");

export default function AnnouncementDetailPage() {
  const params = useParams<{ id: string }>();
  const [announcement, setAnnouncement] = useState<Announcement | null | undefined>(undefined);
  const [neighbors, setNeighbors] = useState<{ newer: Announcement | null; older: Announcement | null }>({
    newer: null,
    older: null,
  });

  useEffect(() => {
    let cancelled = false;
    // 조회수를 먼저 올린 뒤 읽어서, 방금 본 것까지 포함한 누적 조회수를 보여준다.
    recordAnnouncementViewOncePerSession(params.id)
      .catch(() => false)
      .then(() => getAnnouncement(params.id))
      .then((a) => !cancelled && setAnnouncement(a))
      .catch(() => !cancelled && setAnnouncement(null));
    // 이전·다음 글 — 못 불러와도 본문은 그대로 보인다.
    listAnnouncements()
      .then((list) => {
        if (cancelled) return;
        const i = list.findIndex((a) => a.id === params.id);
        setNeighbors({ newer: i > 0 ? list[i - 1] : null, older: i >= 0 ? (list[i + 1] ?? null) : null });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-sm font-semibold text-primary">
        <Link href="/announcements" className="hover:underline">
          공지사항
        </Link>
      </p>

      {announcement === undefined && <ArticleSkeleton />}

      {announcement === null && (
        <div className="py-20 text-center">
          <p className="text-sm text-muted">존재하지 않거나 삭제된 공지사항이에요.</p>
          <Link href="/announcements" className="mt-4 inline-block">
            <Button size="sm" variant="outline">
              <List size={15} /> 목록으로
            </Button>
          </Link>
        </div>
      )}

      {announcement && (
        <>
          <article className="mt-3">
            <header className="border-b border-border pb-5">
              <h1 className="text-xl font-extrabold leading-snug text-foreground sm:text-2xl">{announcement.title}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span className="flex items-center gap-1">
                  <CalendarDays size={13} /> {formatDate(announcement.createdAt)}
                </span>
                {announcement.updatedAt && formatDate(announcement.updatedAt) !== formatDate(announcement.createdAt) && (
                  <span>수정 {formatDate(announcement.updatedAt)}</span>
                )}
                <span className="flex items-center gap-1">
                  <Eye size={13} /> 조회 {announcement.viewCount.toLocaleString("ko-KR")}
                </span>
              </div>
            </header>
            <div className="min-h-48 py-8">
              {announcement.images.length > 0 && (
                <div className="mb-6 flex flex-col items-center gap-4">
                  {announcement.images.map((img) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={img.path} src={img.url} alt={img.name} className="max-w-full rounded-lg" />
                  ))}
                </div>
              )}
              {announcement.content.trim() && (
                <ProgramContent content={announcement.content} className="text-[15px] leading-7" />
              )}
            </div>
            {announcement.attachments.length > 0 && (
              <div className="mb-8 rounded-xl bg-surface px-4 py-3">
                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Paperclip size={13} /> 첨부파일 {announcement.attachments.length}
                </p>
                <ul className="flex flex-col gap-1">
                  {announcement.attachments.map((f) => (
                    <li key={f.path}>
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        download={f.name}
                        className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline"
                      >
                        <Download size={14} className="shrink-0" />
                        <span className="truncate">{f.name}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>

          <nav aria-label="다른 공지" className="border-y border-border text-sm">
            <NeighborLink label="다음 글" icon={<ChevronUp size={15} />} item={neighbors.newer} />
            <div className="border-t border-border" />
            <NeighborLink label="이전 글" icon={<ChevronDown size={15} />} item={neighbors.older} />
          </nav>

          <div className="mt-8 flex justify-center">
            <Link href="/announcements">
              <Button variant="outline">
                <List size={16} /> 목록으로
              </Button>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

function NeighborLink({ label, icon, item }: { label: string; icon: React.ReactNode; item: Announcement | null }) {
  const head = (
    <span className="flex w-20 shrink-0 items-center gap-1 font-semibold text-muted">
      {icon} {label}
    </span>
  );
  if (!item) {
    return (
      <div className="flex items-center gap-3 px-2 py-3.5 sm:px-4">
        {head}
        <span className="text-muted/70">없음</span>
      </div>
    );
  }
  return (
    <Link
      href={`/announcements/${item.id}`}
      className="group flex items-center gap-3 px-2 py-3.5 transition hover:bg-surface/60 sm:px-4"
    >
      {head}
      <span className="min-w-0 flex-1 truncate text-foreground group-hover:text-primary">{item.title}</span>
      <span className="hidden shrink-0 text-xs text-muted sm:block">{formatDate(item.createdAt)}</span>
    </Link>
  );
}
