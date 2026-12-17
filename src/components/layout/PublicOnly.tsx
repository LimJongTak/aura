"use client";

import { usePathname } from "next/navigation";

/** 홈페이지 공통 틀을 콘솔 화면에서 숨긴다.
 *  - 관리자 콘솔(/admin/*): 자체 상단 바를 쓰므로 모두 숨긴다. /admin/login은 콘솔 밖 화면이라 그대로 보여준다.
 *  - 학생 마이페이지(/mypage/*): 메인과 오가기 편하게 상단 메뉴는 같이 쓰고(showInMyPage), 푸터·퀵메뉴만 숨긴다. */
export function PublicOnly({ showInMyPage = false, children }: { showInMyPage?: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  const hidden = (under("/admin") && pathname !== "/admin/login") || (under("/mypage") && !showInMyPage);
  return hidden ? null : <>{children}</>;
}
