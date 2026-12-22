import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { recordView } from "@/lib/firestore/visits";
import { deleteProgramFile } from "@/lib/storage/programFiles";
import type { Announcement, ProgramFile } from "@/types/models";

const announcementsRef = () => collection(db, "announcements");

// 조회수·이미지·첨부 기능 전에 쓴 공지에는 해당 필드가 없다 — 0과 빈 목록으로 본다.
const toAnnouncement = (id: string, data: Record<string, unknown>): Announcement =>
  ({
    id,
    ...data,
    viewCount: Number(data.viewCount ?? 0),
    images: Array.isArray(data.images) ? data.images : [],
    attachments: Array.isArray(data.attachments) ? data.attachments : [],
  }) as Announcement;

export function subscribeAnnouncements(cb: (announcements: Announcement[]) => void) {
  const q = query(announcementsRef(), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => toAnnouncement(d.id, d.data())));
  });
}

/** 최신순 전체 목록 — 상세 화면의 이전·다음 글에 쓴다. */
export async function listAnnouncements(): Promise<Announcement[]> {
  const snap = await getDocs(query(announcementsRef(), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => toAnnouncement(d.id, d.data()));
}

/** 올린 지 7일이 안 된 공지 — 목록에 NEW 표시. */
export const isNewAnnouncement = (a: Pick<Announcement, "createdAt">) => Date.now() - a.createdAt < 7 * 24 * 60 * 60 * 1000;

/** 목록 미리보기용 한 줄 — 양식 소제목(■)·표 줄을 걷어내고 내용만 이어 붙인다. */
export function announcementPreview(content: string): string {
  return content
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("|") && !/^■/.test(l))
    .map((l) => l.replace(/^[-·•]\s*/, ""))
    .filter(Boolean)
    .join(" · ");
}

export async function getAnnouncement(id: string): Promise<Announcement | null> {
  const snap = await getDoc(doc(db, "announcements", id));
  if (!snap.exists()) return null;
  return toAnnouncement(snap.id, snap.data());
}

/** 공지 조회수 +1 — 같은 탭에서 새로고침할 때마다 오르지 않도록 브라우저 세션당 한 번만 센다.
 *  세었으면 true (화면의 숫자를 바로 1 올리는 데 쓴다). */
export async function recordAnnouncementViewOncePerSession(id: string): Promise<boolean> {
  const key = `announcement-viewed-${id}`;
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    return false; // sessionStorage를 쓸 수 없는 환경에서는 조회수만 생략한다.
  }
  const { data } = await recordView({ announcementId: id });
  return data.counted;
}

export interface AnnouncementInput {
  title: string;
  content: string;
  images: ProgramFile[];
  attachments: ProgramFile[];
}

/** 새 공지 ID — 파일을 글보다 먼저 올려야 해서(경로에 ID가 들어간다) 저장 전에 만든다. */
export const newAnnouncementId = () => doc(announcementsRef()).id;

export async function createAnnouncement(id: string, input: AnnouncementInput): Promise<void> {
  await setDoc(doc(db, "announcements", id), { ...input, createdAt: Date.now() });
}

export async function updateAnnouncement(id: string, input: AnnouncementInput): Promise<void> {
  await updateDoc(doc(db, "announcements", id), { ...input, updatedAt: Date.now() });
}

/** 공지와 거기 붙은 이미지·첨부파일을 함께 지운다. */
export async function deleteAnnouncement(announcement: Announcement): Promise<void> {
  await deleteDoc(doc(db, "announcements", announcement.id));
  await Promise.all([...announcement.images, ...announcement.attachments].map(deleteProgramFile));
}
