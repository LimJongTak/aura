"use client";

import Link from "next/link";
import { EligibilityCheckForm } from "@/components/apply/EligibilityCheckForm";
import { useStudentConsole } from "@/components/mypage/StudentConsoleData";
import { StudentPageHeader } from "@/components/mypage/ui";

export default function MyEligibilityPage() {
  const { student, isPreview, reload } = useStudentConsole();
  return (
    <div className="max-w-3xl">
      <StudentPageHeader
        title="이수요건 확인"
        description="성적증명서를 첨부해 지금까지의 이수 현황을 내면, 사업단이 항목별 충족 여부를 확인해드려요."
      />
      <p className="mb-4 rounded-xl border border-border bg-white px-4 py-3 text-xs text-muted">
        여기서 &quot;충족&quot; 판정을 받아도 장학금이 자동으로 지급되지 않아요. 장학금은{" "}
        <Link href="/mypage/advanced/apply" className="font-semibold text-primary hover:underline">
          중고급 이수 신청
        </Link>
        을 따로 해야 하고, 여기서 첨부한 성적증명서는 그때 자동으로 채워져요.
      </p>
      <EligibilityCheckForm student={student} isPreview={isPreview} onSubmitted={reload} />
    </div>
  );
}
