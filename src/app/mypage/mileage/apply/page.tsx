"use client";

import { MileageApplyForm } from "@/components/apply/MileageApplyForm";
import { useStudentConsole } from "@/components/mypage/StudentConsoleData";
import { StudentPageHeader } from "@/components/mypage/ui";

export default function MyMileageApplyPage() {
  const { student, isPreview, reload } = useStudentConsole();
  return (
    <div className="max-w-3xl">
      <StudentPageHeader title="마일리지 신청" description="참여한 활동을 고르고 증빙서류를 첨부해 신청하세요." />
      <MileageApplyForm student={student} isPreview={isPreview} onSubmitted={reload} />
    </div>
  );
}
