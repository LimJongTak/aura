"use client";

import { Suspense } from "react";
import Link from "next/link";
import { AdvancedApplyForm } from "@/components/apply/AdvancedApplyForm";
import { RequireStudentLogin } from "@/components/auth/RequireStudentLogin";
import { FormSkeleton } from "@/components/ui/Skeleton";

export default function ApplyAdvancedPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-extrabold text-foreground">중고급 이수 신청</h1>
      <p className="mt-1.5 text-sm text-muted">참여학과(인공지능공학전공·전기공학전공·전자공학전공) 학생만 신청 가능합니다.</p>
      <div className="mt-4 rounded-xl border border-primary/30 bg-primary-light px-4 py-3 text-sm text-primary-dark">
        아직 이수 교과목·비교과 참여를 다 채우지 못했나요?{" "}
        <Link href="/apply-advanced/eligibility-check" className="font-semibold underline underline-offset-2">
          이수요건 확인 신청
        </Link>
        에서 지금 상태로 이수요건이 성립하는지 먼저 확인해볼 수 있습니다.
      </div>
      <div className="mt-4">
        <Suspense fallback={<FormSkeleton fields={5} />}>
          <RequireStudentLogin>
            {(student, { isPreview }) => <AdvancedApplyForm student={student} isPreview={isPreview} />}
          </RequireStudentLogin>
        </Suspense>
      </div>
    </div>
  );
}

