"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { getBlob, ref } from "firebase/storage";
import { storage } from "@/lib/firebase/client";
import { isStorageFileUrl } from "@/components/admin/ExternalUrlNotice";

/** 다운로드 URL(…/o/<경로>?alt=media&token=…)에서 Storage 경로를 꺼낸다. */
export function storagePathFromUrl(url: string): string | null {
  if (!isStorageFileUrl(url)) return null;
  const m = url.match(/\/o\/([^?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * 학생이 올린 증빙·성적증명서·신청서를 여는 링크.
 * 파일의 공개 다운로드 토큰은 서버(revokeFileDownloadTokens)가 업로드 1시간 뒤 없앤다 — 링크가 메신저 등으로
 * 새도 누구나 계속 열 수 있던 문제를 막기 위해서다. 그래서 여기서는 토큰 URL 대신 로그인한 사용자의 권한
 * (Storage 규칙: 본인·관리자)으로 파일을 받아 새 탭에 연다. Storage 주소가 아닌 예전 외부 링크는 그대로 연다.
 */
export function StorageFileLink({ href, onClick, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  async function open(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.(e);
    const path = storagePathFromUrl(href);
    if (!path || e.defaultPrevented) return;
    e.preventDefault();
    // 팝업 차단을 피하려고 클릭 순간에 창을 먼저 연다(await 뒤에 열면 차단된다).
    const win = window.open("", "_blank");
    try {
      const blob = await getBlob(ref(storage, path));
      const objectUrl = URL.createObjectURL(blob);
      if (win) win.location.href = objectUrl;
      else window.location.href = objectUrl;
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch {
      win?.close();
      alertLater("파일을 열 수 없어요. 권한이 없거나 파일이 삭제됐을 수 있어요.");
    }
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" {...rest} onClick={open}>
      {children}
    </a>
  );
}

function alertLater(message: string) {
  // 오류 안내는 화면 흐름을 막지 않게 다음 틱에 띄운다.
  setTimeout(() => window.alert(message), 0);
}
