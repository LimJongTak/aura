"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase/client";
import { Button } from "@/components/ui/Button";
import { AdminShellSkeleton } from "@/components/ui/Skeleton";
import { AdminPlainShell, AdminShell } from "@/components/admin/AdminShell";
import { TotpEnrollment } from "@/components/admin/TotpEnrollment";
import { useAdminUser } from "@/lib/auth/useAdminUser";

/** /admin/* 전체를 감싸는 레이아웃. 로그인/권한 확인을 여기서 한 번만 하고,
 *  통과하면 관리자 콘솔 틀(AdminShell) 안에 페이지를 렌더링한다.
 *  /admin/login은 로그인 전에도 열려야 하므로 이 가드 대상에서 제외한다. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, user, isAdmin, isSuper, status } = useAdminUser();

  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  if (loading) {
    return <AdminShellSkeleton />;
  }

  if (!user) {
    return (
      <AdminPlainShell>
        <div className="mx-auto max-w-sm px-4 py-16 text-center sm:px-6">
          <p className="text-sm text-muted">관리자 로그인이 필요합니다.</p>
          <Link href="/admin/login">
            <Button className="mt-4">로그인하러 가기</Button>
          </Link>
        </div>
      </AdminPlainShell>
    );
  }

  if (status === "needs-mfa-enroll") {
    return (
      <AdminPlainShell>
        <TotpEnrollment user={user} />
      </AdminPlainShell>
    );
  }

  if (status === "needs-relogin") {
    return (
      <AdminPlainShell>
        <div className="mx-auto max-w-sm px-4 py-16 text-center sm:px-6">
          <p className="text-sm text-muted">
            관리자 로그인이 만료되었거나 2단계 인증 없이 로그인되어 있습니다. 다시 로그인해주세요.
          </p>
          <Button
            className="mt-4"
            onClick={async () => {
              await signOut(auth);
              router.push("/admin/login");
            }}
          >
            다시 로그인
          </Button>
        </div>
      </AdminPlainShell>
    );
  }

  if (!isAdmin) {
    return (
      <AdminPlainShell>
        <div className="mx-auto max-w-sm px-4 py-16 text-center sm:px-6">
          <p className="text-sm text-muted">
            {user.email} 계정에는 관리자 권한이 없습니다.
          </p>
        </div>
      </AdminPlainShell>
    );
  }

  return (
    <AdminShell email={user.email} isSuper={isSuper}>
      {children}
    </AdminShell>
  );
}
