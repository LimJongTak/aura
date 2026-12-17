"use client";

import Link from "next/link";
import { EligibilityCheckForm } from "@/components/apply/EligibilityCheckForm";
import { RequireStudentLogin } from "@/components/auth/RequireStudentLogin";

export default function EligibilityCheckPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-extrabold text-foreground">중고급 이수요건 확인</h1>
      <p className="mt-1.5 text-sm text-muted">
        참여학과(인공지능공학전공·전기공학전공·전자공학전공) 학생만 신청 가능합니다. 성적증명서를 첨부해 지금까지의
        이수 현황을 제출하면, 사업단이 이수 교과목·몰입형·비교과 각 항목의 충족 여부를 확인해드립니다.
      </p>
      <div className="mt-4 rounded-xl border border-border bg-surface px-4 py-3 text-xs text-muted">
        여기서 &quot;충족&quot; 판정을 받아도 자동으로 장학금이 지급되지 않습니다. 실제 장학금은{" "}
        <Link href="/apply-advanced" className="font-semibold text-primary hover:underline">
          중고급 이수 신청
        </Link>
        을 별도로 제출해야 합니다 (여기서 첨부한 성적증명서는 그때 다시 올리지 않아도 자동으로 채워집니다).
      </div>
      <div className="mt-4">
        <RequireStudentLogin>
          {(student, { isPreview }) => <EligibilityCheckForm student={student} isPreview={isPreview} />}
        </RequireStudentLogin>
      </div>
    </div>
  );
}

