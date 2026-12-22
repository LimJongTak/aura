"use client";

import { Suspense } from "react";
import Link from "next/link";
import { AdvancedApplyForm } from "@/components/apply/AdvancedApplyForm";
import { useStudentConsole } from "@/components/mypage/StudentConsoleData";
import { StudentPageHeader } from "@/components/mypage/ui";
import { FormSkeleton } from "@/components/ui/Skeleton";

export default function MyAdvancedApplyPage() {
  const { student, isPreview, reload } = useStudentConsole();
  return (
    <div className="max-w-3xl">
      <StudentPageHeader
        title="중고급 이수 신청"
        description={
          <>
            이수를 마친 참여학과 학생이 장학금을 신청하는 화면이에요. 요건이 되는지 궁금하면{" "}
            <Link href="/mypage/advanced/eligibility" className="font-semibold text-primary hover:underline">
              이수요건 확인
            </Link>
            을 먼저 받아보세요.
          </>
        }
      />
      <Suspense fallback={<FormSkeleton fields={5} />}>
        <AdvancedApplyForm student={student} isPreview={isPreview} onSubmitted={reload} />
      </Suspense>
    </div>
  );
}
