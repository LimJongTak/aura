"use client";

import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/admin/PageHeader";
import { HelpModal } from "@/components/admin/HelpModal";
import { Download } from "lucide-react";
import { DEVICE_GUIDE_PDFS, HELP_GROUPS, HELP_TOPICS, type HelpTopic } from "@/lib/admin/helpContent";

export default function AdminHelpPage() {
  const [open, setOpen] = useState<HelpTopic | null>(null);

  return (
    <div>
      <PageHeader title="사용법 안내" description="왼쪽 메뉴의 카테고리별로 묶었어요. 기능별 카드를 눌러 사용 방법을 확인하세요. 각 화면 제목 옆의 ‘사용법’ 버튼으로도 바로 볼 수 있어요." />

      <Card className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-bold text-foreground">기기 등록 안내서 내려받기</p>
          <p className="mt-1 text-xs text-muted">
            사무실 밖에서 쓸 휴대폰·PC에 기기 인증서를 설치하는 방법입니다. 새 기기를 추가할 때 내려받아 보세요.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {DEVICE_GUIDE_PDFS.map((d) => (
            <a
              key={d.href}
              href={d.href}
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-primary transition hover:border-primary hover:bg-primary-light"
            >
              <Download size={15} />
              {d.label}
            </a>
          ))}
        </div>
      </Card>

      <div className="mt-6 flex flex-col gap-8">
        {HELP_GROUPS.map((group) => {
          const topics = HELP_TOPICS.filter((t) => t.group === group);
          if (topics.length === 0) return null;
          return (
            <div key={group}>
              <p className="text-xs font-bold uppercase tracking-wide text-muted">{group}</p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {topics.map((topic) => {
                  const Icon = topic.icon;
                  return (
                    <button key={topic.id} type="button" onClick={() => setOpen(topic)} className="text-left">
                      <Card className="flex h-full items-start gap-3 transition hover:border-primary hover:shadow-md">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary-dark">
                          <Icon size={18} />
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-foreground">{topic.title}</p>
                          <p className="mt-1 text-xs text-muted">{topic.summary}</p>
                        </div>
                      </Card>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {open && <HelpModal topic={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
