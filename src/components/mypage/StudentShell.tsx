"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import {
  Award,
  Bell,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Coins,
  FilePen,
  GraduationCap,
  History,
  House,
  IdCard,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  type LucideIcon,
  Search,
  UserRound,
} from "lucide-react";
import { ConsoleSideNav, useNavCollapsed } from "@/components/console/ConsoleSideNav";
import { CountDot, ConsoleBreadcrumb, type ConsoleNavGroupData, ConsoleNavSheet } from "@/components/console/parts";
import { useStudentConsole } from "@/components/mypage/StudentConsoleData";
import { useUnreadNotificationCount } from "@/components/notifications/useUnreadNotificationCount";

function useNavGroups(pathname: string, unread: number): ConsoleNavGroupData[] {
  const { student, data } = useStudentConsole();
  const advancedPaid = (data?.advancedPayments.length ?? 0) > 0;
  // 참여학과가 아니어도 예전 신청·지급 기록이 있으면 현황은 볼 수 있게 한다.
  const showAdvanced =
    student.isParticipating || advancedPaid || !!data?.advanced.length || !!data?.eligibilityChecks.length;
  // 중고급 이수 장학금은 1회만 받을 수 있어, 이미 받은 학생에게는 신청 메뉴를 숨긴다.
  const canApplyAdvanced = student.isParticipating && !advancedPaid;

  const item = (href: string, label: string, icon: LucideIcon, extra?: { count?: number; leavesConsole?: boolean }) => ({
    href,
    label,
    icon,
    active: pathname === href,
    ...extra,
  });

  return [
    {
      id: "home",
      label: "홈",
      icon: House,
      items: [
        item("/mypage", "대시보드", LayoutDashboard),
        item("/mypage/notifications", "알림", Bell, { count: unread }),
      ],
    },
    {
      id: "mileage",
      label: "마일리지",
      icon: Coins,
      items: [
        item("/mypage/mileage/apply", "마일리지 신청", ClipboardList),
        item("/mypage/mileage", "마일리지 내역", History),
      ],
    },
    ...(showAdvanced
      ? [
          {
            id: "advanced",
            label: "중고급 이수",
            icon: GraduationCap,
            items: [
              ...(canApplyAdvanced
                ? [
                    item("/mypage/advanced/eligibility", "이수요건 확인", ListChecks),
                    item("/mypage/advanced/apply", "중고급 이수 신청", FilePen),
                  ]
                : []),
              item("/mypage/advanced", "신청 현황 · 이수증", Award),
            ],
          },
        ]
      : []),
    {
      id: "programs",
      label: "프로그램",
      icon: CalendarCheck,
      items: [
        item("/mypage/programs", "내 프로그램", CalendarDays),
        item("/programs", "프로그램 찾기", Search, { leavesConsole: true }),
      ],
    },
    {
      id: "account",
      label: "내 계정",
      icon: UserRound,
      items: [
        item("/mypage/profile", "내 정보", IdCard),
        item("/change-password", "비밀번호 변경", KeyRound, { leavesConsole: true }),
      ],
    },
  ];
}

/** 학생 마이페이지 콘솔 틀: 왼쪽 카테고리 메뉴(관리자 콘솔과 같은 방식) + 내용. 상단은 메인과 같은 Header(높이 68px + 테두리 1px)를 그대로 쓴다. */
export function StudentShell({ previewBanner, children }: { previewBanner: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  const { student } = useStudentConsole();
  const [sheetOpen, setSheetOpen] = useState(false);
  const { collapsed, toggle } = useNavCollapsed("aura-mypage-nav-collapsed");
  const unread = useUnreadNotificationCount(student.studentId);
  const groups = useNavGroups(pathname, unread);
  const group = groups.find((g) => g.items.some((i) => i.active));
  const current = group?.items.find((i) => i.active);
  const CurrentIcon = current?.icon ?? LayoutDashboard;

  return (
    <div className="console-shell">
      {/* 휴대폰·태블릿: 현재 화면 이름 + 마이페이지 메뉴 버튼 */}
      <div className="sticky top-[69px] z-30 flex items-center gap-2 border-b border-border bg-white px-4 py-2 sm:px-6 lg:hidden">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold text-foreground">
          <CurrentIcon size={16} className="shrink-0 text-primary" />
          <span className="truncate">{current?.label ?? "마이페이지"}</span>
        </span>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold text-foreground active:bg-surface"
        >
          <LayoutGrid size={14} /> 마이페이지 메뉴
          <CountDot count={unread} unit="개 안 읽은 알림" />
        </button>
      </div>

      <div className="flex">
        <ConsoleSideNav
          groups={groups}
          pathname={pathname}
          collapsed={collapsed}
          onToggleCollapsed={toggle}
          className="top-[69px] h-[calc(100dvh-69px)]"
        />
        <div className="min-w-0 flex-1">
          <div className="console-content mx-auto max-w-5xl px-4 pb-10 pt-4 sm:px-6 lg:pt-5">
            {previewBanner}
            {group && current && (
              <ConsoleBreadcrumb trail={[{ label: group.label }, { label: current.label }]} />
            )}
            {/* 메뉴를 옮길 때 내용만 부드럽게 나타난다 */}
            <div key={pathname} className="console-page-enter">
              {children}
            </div>
            <p className="mt-12 border-t border-border pt-4 text-xs text-muted">
              국립순천대학교 AI인재양성부트캠프사업단 · 문의 061-750-5390 · 5391 · 5393 · 5394 · 5396
            </p>
          </div>
        </div>
      </div>

      {sheetOpen && <ConsoleNavSheet title="마이페이지 메뉴" groups={groups} onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
