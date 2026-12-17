"use client";

import { RequireStudentLogin } from "@/components/auth/RequireStudentLogin";
import { MyProgramApplicationList } from "@/components/programs/MyProgramApplicationList";
import { ProgramTabs } from "@/components/programs/shared";

export default function MyProgramApplicationsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-2xl font-extrabold text-foreground sm:text-3xl">신청내역</h1>
      <p className="mt-2 text-sm text-muted">
        내가 신청한 프로그램과 결과를 확인하세요. 마일리지는 프로그램이 끝난 뒤 지급 요건 확인을 거쳐 지급돼요.
      </p>
      <div className="mt-6">
        <ProgramTabs active="my" />
      </div>
      <div className="mt-6">
        <RequireStudentLogin>
          {(student, { isPreview }) => <MyProgramApplicationList student={student} isPreview={isPreview} />}
        </RequireStudentLogin>
      </div>
    </div>
  );
}

