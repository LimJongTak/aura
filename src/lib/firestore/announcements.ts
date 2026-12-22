import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { recordView } from "@/lib/firestore/visits";
import type { Announcement } from "@/types/models";

const announcementsRef = () => collection(db, "announcements");

// 조회수 기능 전에 쓴 공지에는 viewCount가 없다 — 0으로 본다.
const toAnnouncement = (id: string, data: Record<string, unknown>): Announcement =>
  ({ id, ...data, viewCount: Number(data.viewCount ?? 0) }) as Announcement;

export function subscribeAnnouncements(cb: (announcements: Announcement[]) => void) {
  const q = query(announcementsRef(), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => toAnnouncement(d.id, d.data())));
  });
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
}

export async function createAnnouncement(input: AnnouncementInput): Promise<void> {
  await addDoc(announcementsRef(), { ...input, createdAt: Date.now() });
}

export async function updateAnnouncement(id: string, input: AnnouncementInput): Promise<void> {
  await updateDoc(doc(db, "announcements", id), { ...input, updatedAt: Date.now() });
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await deleteDoc(doc(db, "announcements", id));
}
