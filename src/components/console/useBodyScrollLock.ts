import { useEffect } from "react";

/** 전체 화면 메뉴·검색창이 열려 있는 동안 뒤 페이지가 스크롤되지 않게 한다. */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);
}
