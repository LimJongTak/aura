import type { MileageApplication } from "@/types/models";

/**
 * 몰입형(클라우드 기업 부트캠프) 마일리지는 사업단이 "2026 여름학기 네이버클라우드 부트캠프"처럼
 * "{연도} {여름|겨울}학기 … 부트캠프" 이름으로 일괄지급한다. 같은 부트캠프가 중고급 이수의 몰입형
 * 교과목으로도 인정되므로, 중고급 이수 장학금을 받는 학생은 이 마일리지를 회수해야 한다.
 * (해커톤처럼 이름에 "부트캠프사업단"이 들어간 다른 활동은 이 패턴에 걸리지 않는다.)
 */
export const IMMERSIVE_ACTIVITY_PATTERN = /^\d{4}\s*(여름|겨울)\s*학기\s.*부트캠프\s*\d*$/;

export const DEFAULT_IMMERSIVE_RECALL_REASON = "중고급 이수장학금 수혜로 몰입형(부트캠프) 마일리지 중복 인정 불가";

export function isImmersiveMileage(app: Pick<MileageApplication, "activityName">): boolean {
  return IMMERSIVE_ACTIVITY_PATTERN.test(app.activityName.trim());
}

/** 아직 회수하지 않은 몰입형 마일리지 가운데 중고급 이수(승인) 학생 것 — 회수해야 할 건. */
export function isPendingImmersiveRecall(app: MileageApplication, advancedStudentIds: Set<string>): boolean {
  return app.status === "승인" && !app.recalled && isImmersiveMileage(app) && advancedStudentIds.has(app.studentId);
}
