"use client";

import { RequireStudentLogin } from "@/components/auth/RequireStudentLogin";
import { StudentConsoleProvider } from "@/components/mypage/StudentConsoleData";
import { StudentShell } from "@/components/mypage/StudentShell";

/** /mypage/* 전체를 감싸는 학생 콘솔. 로그인 확인과 학생 데이터 조회를 여기서 한 번만 하고,
 *  각 화면은 useStudentConsole()로 꺼내 쓴다. */
export default function MyPageLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireStudentLogin embedPreviewBanner>
      {(student, { isPreview, previewBanner }) => (
        <StudentConsoleProvider student={student} isPreview={isPreview}>
          <StudentShell previewBanner={previewBanner}>{children}</StudentShell>
        </StudentConsoleProvider>
      )}
    </RequireStudentLogin>
  );
}
