"use client";

import { MileageApplyForm } from "@/components/apply/MileageApplyForm";
import { RequireStudentLogin } from "@/components/auth/RequireStudentLogin";

export default function ApplyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-extrabold text-foreground">마일리지 신청</h1>
      <div className="mt-4">
        <RequireStudentLogin>
          {(student, { isPreview }) => <MileageApplyForm student={student} isPreview={isPreview} />}
        </RequireStudentLogin>
      </div>
    </div>
  );
}

