"use client";

import { useEffect, useState } from "react";
import { Eye, ImageIcon, ImagePlus, Paperclip, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import {
  announcementPreview,
  createAnnouncement,
  deleteAnnouncement,
  newAnnouncementId,
  subscribeAnnouncements,
  updateAnnouncement,
  type AnnouncementInput,
} from "@/lib/firestore/announcements";
import { deleteProgramFile, PROGRAM_FILE_MAX_BYTES, uploadAnnouncementFile } from "@/lib/storage/programFiles";
import type { Announcement, ProgramFile } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/admin/PageHeader";
import { CardStackSkeleton } from "@/components/ui/Skeleton";
import { ProgramContentEditor } from "@/components/admin/ProgramContentEditor";

/** 공지사항용 본문 양식 — 버튼을 누르면 "■ 소제목 / - " 이 커서 위치에 들어간다. */
const ANNOUNCEMENT_SECTIONS = ["개요", "대상", "일정", "주요 내용", "신청·제출 방법", "유의사항", "문의처"];

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [editing, setEditing] = useState<Announcement | "new" | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const unsub = subscribeAnnouncements((list) => {
      setAnnouncements(list);
      setLoaded(true);
    });
    return () => unsub();
  }, []);

  async function handleDelete(a: Announcement) {
    const files = a.images.length + a.attachments.length;
    if (!confirm(`이 공지사항을 삭제할까요?${files > 0 ? `\n붙어 있는 이미지·첨부파일 ${files}개도 함께 지워져요.` : ""}`)) return;
    try {
      await deleteAnnouncement(a);
    } catch {
      alert("삭제에 실패했어요. 잠시 후 다시 시도해주세요.");
    }
  }

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="공지사항 관리"
        description="학생들에게 보여줄 공지사항을 작성·수정·삭제해요."
        actions={
          !editing && (
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus size={16} /> 새 공지
            </Button>
          )
        }
      />

      {editing && (
        <AnnouncementForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? null : editing}
          onDone={() => setEditing(null)}
        />
      )}

      <ul className="mt-6 flex flex-col gap-3">
        {announcements.map((a) => (
          <li key={a.id}>
            <Card className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-foreground">{a.title}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted">{announcementPreview(a.content)}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  <span>{new Date(a.createdAt).toLocaleDateString("ko-KR")}</span>
                  <span className="flex items-center gap-1">
                    <Eye size={12} /> 누적 조회 {a.viewCount.toLocaleString("ko-KR")}
                  </span>
                  {a.images.length > 0 && (
                    <span className="flex items-center gap-1">
                      <ImageIcon size={12} /> 이미지 {a.images.length}
                    </span>
                  )}
                  {a.attachments.length > 0 && (
                    <span className="flex items-center gap-1">
                      <Paperclip size={12} /> 첨부 {a.attachments.length}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button onClick={() => setEditing(a)} className="text-muted hover:text-primary" aria-label="수정">
                  <Pencil size={16} />
                </button>
                <button onClick={() => handleDelete(a)} className="text-muted hover:text-danger" aria-label="삭제">
                  <Trash2 size={16} />
                </button>
              </div>
            </Card>
          </li>
        ))}
        {!loaded && <li>
            <CardStackSkeleton heights={["h-24","h-24","h-24"]} />
          </li>}
        {loaded && announcements.length === 0 && !editing && (
          <p className="py-10 text-center text-sm text-muted">등록된 공지사항이 없어요.</p>
        )}
      </ul>
    </div>
  );
}

function AnnouncementForm({ initial, onDone }: { initial: Announcement | null; onDone: () => void }) {
  // 새 공지도 파일 경로에 쓸 ID가 필요해서 미리 만든다.
  const [announcementId] = useState(() => initial?.id ?? newAnnouncementId());
  const [title, setTitle] = useState(initial?.title ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [images, setImages] = useState<ProgramFile[]>(initial?.images ?? []);
  const [attachments, setAttachments] = useState<ProgramFile[]>(initial?.attachments ?? []);
  // 이번 편집에서 새로 올렸다가 저장하지 않고 나가거나 빼버린 파일 정리용
  const [uploadedThisEdit, setUploadedThisEdit] = useState<ProgramFile[]>([]);
  const [uploading, setUploading] = useState<"images" | "attachments" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const initialFiles = initial ? [...initial.images, ...initial.attachments] : [];

  async function handleUpload(kind: "images" | "attachments", files: FileList | null) {
    if (!files || files.length === 0) return;
    const list = [...files];
    if (list.some((f) => f.size > PROGRAM_FILE_MAX_BYTES)) {
      setError("파일은 20MB 이하만 올릴 수 있어요.");
      return;
    }
    if (kind === "images" && list.some((f) => !f.type.startsWith("image/"))) {
      setError("이미지 파일(jpg, png, gif 등)만 올릴 수 있어요.");
      return;
    }
    setError(null);
    setUploading(kind);
    try {
      const uploaded = await Promise.all(list.map((f) => uploadAnnouncementFile(announcementId, f)));
      setUploadedThisEdit((prev) => [...prev, ...uploaded]);
      if (kind === "images") setImages((prev) => [...prev, ...uploaded]);
      else setAttachments((prev) => [...prev, ...uploaded]);
    } catch {
      setError("파일 업로드에 실패했어요.");
    } finally {
      setUploading(null);
    }
  }

  function removeFile(kind: "images" | "attachments", file: ProgramFile) {
    if (kind === "images") setImages((prev) => prev.filter((f) => f.path !== file.path));
    else setAttachments((prev) => prev.filter((f) => f.path !== file.path));
    // 이번에 막 올린 파일은 바로 지운다. 기존 글의 파일은 저장 시점에 지운다.
    if (uploadedThisEdit.some((f) => f.path === file.path)) deleteProgramFile(file);
  }

  function moveImage(index: number, dir: -1 | 1) {
    setImages((prev) => {
      const j = index + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("제목을 입력해주세요.");
      return;
    }
    // 포스터 이미지만으로 안내하는 공지도 있어서, 이미지가 있으면 본문은 비워둘 수 있다.
    if (!content.trim() && images.length === 0) {
      setError("내용을 입력하거나 이미지를 1개 이상 올려주세요.");
      return;
    }

    setSubmitting(true);
    setError(null);
    const input: AnnouncementInput = { title: title.trim(), content: content.trim(), images, attachments };
    try {
      if (initial) {
        await updateAnnouncement(initial.id, input);
        // 저장된 글에서 빠진 기존 파일은 Storage에서도 정리한다.
        const kept = new Set([...images, ...attachments].map((f) => f.path));
        initialFiles.filter((f) => !kept.has(f.path)).forEach(deleteProgramFile);
      } else {
        await createAnnouncement(announcementId, input);
      }
      onDone();
    } catch {
      setError("저장에 실패했어요");
      setSubmitting(false);
    }
  }

  function handleCancel() {
    uploadedThisEdit.filter((f) => !initialFiles.some((g) => g.path === f.path)).forEach(deleteProgramFile);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6">
      <Card className="flex flex-col gap-5">
        <h2 className="font-bold text-foreground">{initial ? "공지 수정" : "새 공지"}</h2>

        <Field label="제목" required>
          <Input placeholder="공지 제목" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
        </Field>

        <Field label="이미지" hint="본문 위에 올린 순서대로 표시돼요 (포스터·안내 이미지 등)">
          {images.length > 0 && (
            <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {images.map((img, i) => (
                <div key={img.path} className="relative overflow-hidden rounded-xl border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt={img.name} className="aspect-square w-full object-cover" />
                  <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/50 px-1.5 py-1 text-white">
                    <div className="flex gap-1">
                      <button type="button" onClick={() => moveImage(i, -1)} className="px-1 text-xs" aria-label="앞으로">
                        ←
                      </button>
                      <button type="button" onClick={() => moveImage(i, 1)} className="px-1 text-xs" aria-label="뒤로">
                        →
                      </button>
                    </div>
                    <button type="button" onClick={() => removeFile("images", img)} aria-label="이미지 삭제">
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <UploadButton
            icon={<ImagePlus size={15} />}
            label="이미지 추가"
            accept="image/*"
            loading={uploading === "images"}
            onFiles={(f) => handleUpload("images", f)}
          />
        </Field>

        <Field label="내용" required={images.length === 0} hint={images.length > 0 ? "이미지가 있으면 비워둬도 돼요" : undefined}>
          <ProgramContentEditor
            value={content}
            onChange={setContent}
            sections={ANNOUNCEMENT_SECTIONS}
            placeholder="위의 버튼으로 양식을 넣고 내용을 채워주세요. (개요, 대상, 일정, 유의사항, 문의처 등)"
          />
        </Field>

        <Field label="첨부파일" hint="안내문, 제출 양식 등 — 학생이 내려받을 수 있어요">
          {attachments.length > 0 && (
            <ul className="mb-2 flex flex-col gap-1">
              {attachments.map((f) => (
                <li key={f.path} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-sm">
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-w-0 items-center gap-1.5 truncate text-primary hover:underline"
                  >
                    <Paperclip size={14} className="shrink-0" /> {f.name}
                  </a>
                  <button
                    type="button"
                    onClick={() => removeFile("attachments", f)}
                    className="text-muted hover:text-danger"
                    aria-label="첨부 삭제"
                  >
                    <X size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <UploadButton
            icon={<Upload size={15} />}
            label="파일 추가"
            loading={uploading === "attachments"}
            onFiles={(f) => handleUpload("attachments", f)}
          />
        </Field>

        {error && <p className="text-sm font-medium text-danger">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" size="sm" onClick={handleCancel} disabled={submitting}>
            취소
          </Button>
          <Button type="submit" size="sm" loading={submitting} disabled={uploading !== null}>
            저장
          </Button>
        </div>
      </Card>
    </form>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-muted">
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
        {hint && <span className="ml-2 font-normal">{hint}</span>}
      </p>
      {children}
    </div>
  );
}

function UploadButton({
  icon,
  label,
  accept,
  loading,
  onFiles,
}: {
  icon: React.ReactNode;
  label: string;
  accept?: string;
  loading: boolean;
  onFiles: (files: FileList | null) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3.5 py-2 text-sm font-semibold text-foreground transition hover:border-primary hover:text-primary">
      {loading ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : icon}
      {loading ? "업로드 중..." : label}
      <input
        type="file"
        multiple
        accept={accept}
        className="hidden"
        disabled={loading}
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );
}
