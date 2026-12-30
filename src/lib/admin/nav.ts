import type { LucideIcon } from "lucide-react";
import {
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Coins,
  FileBadge,
  Globe,
  GraduationCap,
  HelpCircle,
  House,
  KeyRound,
  LayoutDashboard,
  Link2,
  ListTree,
  Megaphone,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Table2,
  Undo2,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import type { AdminPendingCounts } from "@/lib/auth/useAdminPendingCounts";

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** 메뉴 검색(Ctrl+K)에서 이름 아래에 보이는 한 줄 설명. */
  description: string;
  /** 메뉴 검색에서 이름 말고도 찾을 수 있는 말들. */
  keywords?: string;
  exact?: boolean;
  badge?: keyof AdminPendingCounts;
  /** 최고 관리자에게만 보이는 메뉴(서버도 최고 관리자만 허용한다). */
  superOnly?: boolean;
}

export interface AdminNavCategory {
  id: string;
  label: string;
  icon: LucideIcon;
  items: AdminNavItem[];
}

/** 관리자 콘솔 메뉴. "누구의/무슨 업무인지"로 7개 카테고리로 묶고, 화면에는 고른 카테고리의
 *  메뉴만 보여준다. 카테고리 이름은 helpContent의 HELP_GROUPS와 맞춘다. */
export const ADMIN_NAV: AdminNavCategory[] = [
  {
    id: "home",
    label: "홈",
    icon: House,
    items: [
      { href: "/admin", label: "대시보드", icon: LayoutDashboard, exact: true, badge: "review", description: "새로 들어온 신청 검토 · 승인/반려", keywords: "신청 검토 승인 반려 이수요건" },
      { href: "/admin/history", label: "처리 내역", icon: ClipboardList, description: "승인·반려가 끝난 신청 기록", keywords: "승인 반려 기록 이력" },
      { href: "/admin/help", label: "사용법 안내", icon: HelpCircle, description: "화면별 사용 방법과 기기 등록 안내서", keywords: "도움말 매뉴얼 기기 등록" },
    ],
  },
  {
    id: "students",
    label: "학생",
    icon: Users,
    items: [
      { href: "/admin/students", label: "학생 관리", icon: Users, description: "학생 명단 · 마일리지 순위 · 상세 정보", keywords: "명단 순위 계좌 전화번호 엑셀" },
      { href: "/admin/registrations", label: "학생 등록 신청", icon: UserPlus, badge: "registrations", description: "새로 가입을 신청한 학생 승인", keywords: "가입 승인 회원" },
      { href: "/admin/notifications", label: "학생 알림", icon: Bell, description: "학생 마이페이지 알림함으로 알림 보내기", keywords: "메시지 발송 자동 알림" },
      { href: "/admin/privacy-consents", label: "개인정보 동의자", icon: ShieldCheck, description: "개인정보 처리에 동의한 학생 명단", keywords: "개인정보 동의자 관리 동의서" },
    ],
  },
  {
    id: "mileage",
    label: "마일리지·지급",
    icon: Coins,
    items: [
      { href: "/admin/payments", label: "지급 관리", icon: Wallet, description: "학기별 장학금 지급 완료 처리", keywords: "장학금 지급완료 계산 엑셀" },
      { href: "/admin/mileage/bulk-grant", label: "일괄지급", icon: Send, description: "여러 학생에게 한 번에 마일리지 지급", keywords: "마일리지 엑셀 단체" },
      { href: "/admin/immersive-recall", label: "몰입형 마일리지 회수", icon: Undo2, description: "중고급 이수가 승인된 학생의 몰입형 마일리지 회수", keywords: "부트캠프 중복 회수" },
      { href: "/admin/score-table", label: "마일리지 점수표", icon: Table2, description: "활동별 점수와 증빙서류 기준", keywords: "배점 기준 증빙" },
    ],
  },
  {
    id: "programs",
    label: "프로그램",
    icon: CalendarCheck,
    items: [
      { href: "/admin/programs", label: "프로그램 관리", icon: CalendarCheck, badge: "programs", description: "프로그램 게시글과 신청자 관리", keywords: "모집 신청자 출석 확정" },
      { href: "/admin/non-curricular", label: "비교과 참여자", icon: BadgeCheck, description: "비교과로 인정되는 프로그램 참여 학생", keywords: "비교과 인정" },
    ],
  },
  {
    id: "advanced",
    label: "중고급 이수",
    icon: GraduationCap,
    items: [
      { href: "/admin/advanced-tracks", label: "트랙 · 신청 관리", icon: BookOpen, description: "트랙과 등급별 이수 교과목 목록", keywords: "교과목 과목 몰입형" },
      { href: "/admin/advanced-completers", label: "이수자 명단", icon: Award, description: "중고급 이수 승인 학생과 장학금 지급 여부", keywords: "중급 고급 장학금 미지급 승인" },
      { href: "/admin/certificates", label: "이수증 관리", icon: FileBadge, description: "이수증 발급과 내려받기 조건", keywords: "발급 번호 pdf" },
    ],
  },
  {
    id: "site",
    label: "사이트 관리",
    icon: Globe,
    items: [
      { href: "/admin/announcements", label: "공지사항 관리", icon: Megaphone, description: "학생에게 보여줄 공지 작성", keywords: "글 게시판" },
      { href: "/admin/menus", label: "메뉴 관리", icon: ListTree, description: "학생 화면 상단 메뉴 구성", keywords: "내비게이션 상단" },
      { href: "/admin/quicklinks", label: "퀵메뉴 관리", icon: Link2, description: "학생 화면 오른쪽 바로가기 버튼", keywords: "바로가기 링크" },
      { href: "/admin/analytics", label: "방문자 통계", icon: BarChart3, description: "기간별 방문자 수", keywords: "접속 조회수 통계" },
    ],
  },
  {
    id: "settings",
    label: "설정",
    icon: Settings,
    items: [
      { href: "/admin/semesters", label: "학기 관리", icon: CalendarDays, description: "마일리지 · 중고급 이수 · 몰입형 학기", keywords: "기간 신청 기간" },
      { href: "/admin/accounts", label: "관리자 계정", icon: KeyRound, superOnly: true, description: "담당자 계정 발급과 허용 IP", keywords: "권한 비밀번호 ip" },
      { href: "/admin/security", label: "보안 로그", icon: ShieldAlert, superOnly: true, description: "로그인 IP · 공격 의심 기록 · 열람 기록", keywords: "차단 ip 횟수 제한" },
    ],
  },
];

export function visibleAdminNav(isSuper: boolean): AdminNavCategory[] {
  return ADMIN_NAV.map((c) => ({ ...c, items: c.items.filter((item) => isSuper || !item.superOnly) })).filter(
    (c) => c.items.length > 0
  );
}

export function isNavItemActive(pathname: string, item: AdminNavItem): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** 현재 경로가 속한 카테고리와 메뉴. */
export function findAdminNav(
  nav: AdminNavCategory[],
  pathname: string
): { category: AdminNavCategory; item: AdminNavItem } | null {
  for (const category of nav) {
    const item = category.items.find((i) => isNavItemActive(pathname, i));
    if (item) return { category, item };
  }
  return null;
}
