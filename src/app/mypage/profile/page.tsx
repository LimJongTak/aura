"use client";

import Link from "next/link";
import { KeyRound } from "lucide-react";
import { PrivateInfoRows } from "@/components/mypage/PrivateInfo";
import { useStudentConsole } from "@/components/mypage/StudentConsoleData";
import { ConsoleLoading, DetailItem, SectionTitle, StudentPageHeader } from "@/components/mypage/ui";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export default function MyProfilePage() {
  const { student, isPreview, data, error, reload } = useStudentConsole();
  return (
    <div className="max-w-3xl">
      <StudentPageHeader title="내 정보" description="연락처와 장학금 수령 계좌, 비밀번호를 관리하세요." />
      {!data ? (
        <ConsoleLoading error={error} onRetry={reload} />
      ) : (
        <div className="flex flex-col gap-6">
          <section>
            <SectionTitle title="학적 정보" />
            <Card className="mt-3 p-5">
              <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <DetailItem label="이름" value={student.name} />
                <DetailItem label="학번" value={student.studentId} />
                <DetailItem label="학과" value={student.department} />
                <DetailItem label="참여학과" value={student.isParticipating ? "참여" : "해당 없음"} />
              </dl>
              <p className="mt-4 text-xs text-muted">학적 정보가 다르면 사업단에 문의해주세요.</p>
            </Card>
          </section>
          <section>
            <SectionTitle title="연락처 · 장학금 수령 계좌" />
            <Card className="mt-3 p-5">
              <PrivateInfoRows />
            </Card>
          </section>
          <section>
            <SectionTitle title="비밀번호" />
            <Card className="mt-3 flex flex-wrap items-center justify-between gap-3 p-5">
              <p className="text-sm text-muted">학교 메일로 인증한 뒤 새 비밀번호로 바꿀 수 있어요.</p>
              {!isPreview && (
                <Link href="/change-password">
                  <Button variant="outline" size="sm">
                    <KeyRound size={14} /> 비밀번호 변경
                  </Button>
                </Link>
              )}
            </Card>
          </section>
        </div>
      )}
    </div>
  );
}
