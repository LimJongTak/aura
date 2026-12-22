import { collection, doc, getDocs, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { ACTIVITY_GROUPS, type ActivityStandard } from "@/types/models";

const activityStandardsRef = () => collection(db, "activityStandards");
/** 학생 신청 점수를 규칙(matchesStandardScore)에서 대조하는 "구분|활동명" → 점수 색인. */
const scoreIndexRef = () => doc(db, "mileageScoreIndex", "current");

/** 구분(ACTIVITY_GROUPS 순서) → 표시 순서 → 활동명 순으로 정렬한다. */
export function sortActivityStandards(list: ActivityStandard[]): ActivityStandard[] {
  const groupRank = (g: string) => {
    const i = ACTIVITY_GROUPS.indexOf(g as (typeof ACTIVITY_GROUPS)[number]);
    return i === -1 ? ACTIVITY_GROUPS.length : i;
  };
  return [...list].sort(
    (a, b) =>
      groupRank(a.category) - groupRank(b.category) ||
      (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) ||
      a.activityName.localeCompare(b.activityName, "ko")
  );
}

export async function listActivityStandards(): Promise<ActivityStandard[]> {
  const snap = await getDocs(activityStandardsRef());
  return sortActivityStandards(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityStandard)));
}

/** 숨기지 않은 항목만 — 홈 점수표·학생 신청·프로그램 작성 화면용. */
export async function listVisibleActivityStandards(): Promise<ActivityStandard[]> {
  return (await listActivityStandards()).filter((s) => !s.hidden);
}

/** 화면에 보여줄 점수 — scoreText가 있으면 그 문구, 없으면 "{mileage}점". */
export function standardScoreLabel(s: Pick<ActivityStandard, "mileage" | "scoreText">): string {
  return s.scoreText?.trim() || `${s.mileage}점`;
}

export const scoreKey = (s: Pick<ActivityStandard, "category" | "activityName">) => `${s.category}|${s.activityName}`;

/** 저장할 점수표 한 줄 — id가 없으면 새 항목. */
export type ActivityStandardDraft = Omit<ActivityStandard, "id"> & { id?: string };

/** 점수표 전체를 한 번에 저장한다. 바뀐 항목·새 항목을 쓰고, 빠진 항목은 지우고, 학생 신청 점수를
 *  검증하는 색인(mileageScoreIndex/current, 숨긴 항목 제외)도 같은 일괄 쓰기로 다시 만든다 — 점수표와 색인이
 *  어긋나면 학생이 바뀐 점수로 신청할 수 없거나 예전 점수로 신청할 수 있게 된다. */
export async function saveActivityStandards(rows: ActivityStandardDraft[], deletedIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  const scores: Record<string, number> = {};
  for (const r of rows) {
    const ref = r.id ? doc(db, "activityStandards", r.id) : doc(activityStandardsRef());
    const data: Omit<ActivityStandard, "id"> = {
      category: r.category,
      activityName: r.activityName,
      mileage: r.mileage,
      requiredDocs: r.requiredDocs,
      order: r.order ?? 0,
      scoreText: r.scoreText ?? "",
      // 숨길 때만 쓴다 — set은 문서를 통째로 바꾸므로 다시 보이게 하면 필드가 빠진다.
      ...(r.hidden ? { hidden: true } : {}),
    };
    batch.set(ref, data);
    // 숨긴 항목은 색인에서 빼서, 화면을 우회해도 학생이 신청할 수 없게 한다.
    if (!r.hidden) scores[scoreKey(r)] = r.mileage;
  }
  for (const id of deletedIds) batch.delete(doc(db, "activityStandards", id));
  batch.set(scoreIndexRef(), { scores, count: Object.keys(scores).length, updatedAt: serverTimestamp() });
  await batch.commit();
}
