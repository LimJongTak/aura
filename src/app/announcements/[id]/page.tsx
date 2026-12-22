"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Eye } from "lucide-react";
import { getAnnouncement, recordAnnouncementViewOncePerSession } from "@/lib/firestore/announcements";
import type { Announcement } from "@/types/models";
import { Card } from "@/components/ui/Card";

export default function AnnouncementDetailPage() {
  const params = useParams<{ id: string }>();
  const [announcement, setAnnouncement] = useState<Announcement | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    // 조회수를 먼저 올린 뒤 읽어서, 방금 본 것까지 포함한 누적 조회수를 보여준다.
    recordAnnouncementViewOncePerSession(params.id)
      .catch(() => false)
      .then(() => getAnnouncement(params.id))
      .then((a) => !cancelled && setAnnouncement(a))
      .catch(() => !cancelled && setAnnouncement(null));
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/announcements" className="flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-primary">
        <ArrowLeft size={16} /> 목록으로
      </Link>

      {announcement === undefined && <p className="mt-10 text-center text-sm text-muted">불러오는 중...</p>}

      {announcement === null && <p className="mt-10 text-center text-sm text-muted">존재하지 않는 공지사항이에요.</p>}

      {announcement && (
        <Card className="mt-6">
          <h1 className="text-xl font-extrabold text-foreground sm:text-2xl">{announcement.title}</h1>
          <p className="mt-2 flex items-center gap-2 text-xs text-muted">
            <span>{new Date(announcement.createdAt).toLocaleDateString("ko-KR")}</span>
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1">
              <Eye size={13} /> 조회 {announcement.viewCount.toLocaleString("ko-KR")}
            </span>
          </p>
          <p className="mt-6 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{announcement.content}</p>
        </Card>
      )}
    </div>
  );
}
