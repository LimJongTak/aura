"use client";

import Link from "next/link";
import { useStudentConsole, type StudentConsoleData } from "@/components/mypage/StudentConsoleData";
import { ConsoleLoading, MiniStat, StudentPageHeader } from "@/components/mypage/ui";
import { MyProgramApplicationList } from "@/components/programs/MyProgramApplicationList";
import { Button } from "@/components/ui/Button";
import { grantedProgramMileage } from "@/types/models";

export default function MyProgramsPage() {
  const { data, error, reload } = useStudentConsole();
  return (
    <div>
      <StudentPageHeader
        title="내 프로그램"
        description="신청한 프로그램의 결과와 마일리지 지급 상태를 확인하고, 신청 기간 안에는 취소할 수 있어요."
        actions={
          <Link href="/programs">
            <Button>프로그램 찾기</Button>
          </Link>
        }
      />
      {data ? <ProgramsContent data={data} /> : <ConsoleLoading error={error} onRetry={reload} />}
    </div>
  );
}

function ProgramsContent({ data }: { data: StudentConsoleData }) {
  const { student, isPreview, reload } = useStudentConsole();
  const { programApps, programs } = data;
  const programPaidApps = programApps.filter((a) => a.status === "지급완료");
  const programPaidMileage = programPaidApps.reduce(
    (sum, a) =>
      sum + grantedProgramMileage(a, programs[a.programId]?.sessions.find((s) => s.id === a.sessionId)),
    0
  );
  const programInProgress = programApps.filter((a) => a.status === "신청" || a.status === "확정").length;
  const programUnpaid = programApps.filter((a) => a.status === "미지급").length;

  return (
    <div className="flex flex-col gap-4">
      {programApps.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MiniStat label="신청한 프로그램" value={programApps.length} />
          <MiniStat label="진행·지급 심사중" value={programInProgress} tone="warning" />
          <MiniStat label="마일리지 지급" value={programPaidApps.length} hint={`총 ${programPaidMileage}점`} tone="success" />
          <MiniStat label="미지급" value={programUnpaid} tone="danger" />
        </div>
      )}
      <p className="rounded-2xl bg-white px-4 py-3 text-xs leading-relaxed text-muted ring-1 ring-border/70">
        프로그램 마일리지는 신청만으로 지급되지 않아요. 프로그램이 끝난 뒤 사업단이 지급 요건(출석·과제 등)을 확인해
        지급하며, 요건을 채우지 못하면 사유와 함께 미지급으로 표시돼요.
      </p>
      <MyProgramApplicationList student={student} isPreview={isPreview} onCanceled={reload} />
    </div>
  );
}
