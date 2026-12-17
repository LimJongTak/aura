import { useEffect, useState } from "react";
import { subscribeMyNotifications } from "@/lib/firestore/notifications";

/** 안 읽은 알림 수. studentId가 null이면 조회하지 않고 0을 돌려준다. */
export function useUnreadNotificationCount(studentId: string | null): number {
  const [state, setState] = useState({ studentId, count: 0 });
  useEffect(() => {
    if (!studentId) return;
    return subscribeMyNotifications(
      studentId,
      (items) => setState({ studentId, count: items.filter((n) => !n.read).length }),
      () => setState({ studentId, count: 0 })
    );
  }, [studentId]);
  return studentId && state.studentId === studentId ? state.count : 0;
}
