"use client";

import { useEffect, useState } from "react";
import { multiFactor, onIdTokenChanged, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db, firebaseConfigured } from "@/lib/firebase/client";

/** 관리자 세션 최대 유지 시간(초) — firestore.rules의 isAdmin()과 같은 12시간. */
export const ADMIN_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

/**
 * - "ok": 관리자 화면을 쓸 수 있음
 * - "not-admin": 관리자 계정이 아니거나 정지된 계정
 * - "needs-mfa-enroll": 관리자지만 아직 인증 앱(TOTP)을 등록하지 않음 → 등록 화면
 * - "needs-relogin": 2단계 인증 없이 로그인했거나 로그인한 지 12시간이 지남 → 다시 로그인
 */
export type AdminStatus = "ok" | "not-admin" | "needs-mfa-enroll" | "needs-relogin";

export interface AdminAuthState {
  loading: boolean;
  user: User | null;
  isAdmin: boolean;
  /** 최고 관리자(관리자 계정·허용 IP 관리 가능). 실제 권한 확인은 Cloud Functions가 한다. */
  isSuper: boolean;
  status: AdminStatus | null;
}

interface Resolved {
  status: AdminStatus;
  isSuper: boolean;
}

/** 같은 탭 세션에서 마지막으로 확인된 관리자 상태를 캐시해서, 하드 새로고침이나
 *  직접 URL 진입 뒤 다시 마운트될 때도 이미 확인된 auth.currentUser와 uid가
 *  같으면 "확인 중..." 화면 없이 바로 시작한다 — [[useStudentSession]]과 동일한
 *  이유. onIdTokenChanged는 항상 다시 붙어서 값이 바뀌면 갱신한다. */
let cachedState: ({ uid: string; user: User } & Resolved) | null = null;

async function resolveStatus(user: User): Promise<Resolved> {
  // 관리자 판정은 서버(Firestore·Storage 규칙, Cloud Functions)가 한다 — 여기서는 규칙이 거부할 상황을 미리
  // 알아채 알맞은 안내 화면을 보여주기 위한 것이다.
  const snap = await getDoc(doc(db, "admins", user.uid));
  if (!snap.exists() || snap.data().disabled === true) return { status: "not-admin", isSuper: false };
  const token = await user.getIdTokenResult();
  if (token.claims.admin !== true) return { status: "not-admin", isSuper: false };
  const isSuper = token.claims.superAdmin === true && snap.data().role === "super";
  if (token.signInSecondFactor !== "totp") {
    const enrolled = multiFactor(user).enrolledFactors.some((f) => f.factorId === "totp");
    return { status: enrolled ? "needs-relogin" : "needs-mfa-enroll", isSuper };
  }
  const authTime = Date.parse(token.authTime) / 1000;
  if (!Number.isFinite(authTime) || Date.now() / 1000 - authTime > ADMIN_SESSION_MAX_AGE_SECONDS) {
    return { status: "needs-relogin", isSuper };
  }
  return { status: "ok", isSuper };
}

const SIGNED_OUT: AdminAuthState = { loading: false, user: null, isAdmin: false, isSuper: false, status: null };

/** admin 클레임 + TOTP 2단계 로그인 + 12시간 이내 로그인 + 정지되지 않은 admins/{uid} 문서가 모두 있어야 관리자로 취급한다. */
export function useAdminUser(): AdminAuthState {
  const [state, setState] = useState<AdminAuthState>(() => {
    if (cachedState && auth.currentUser?.uid === cachedState.uid) {
      const { user, status, isSuper } = cachedState;
      return { loading: false, user, isAdmin: status === "ok", isSuper: status === "ok" && isSuper, status };
    }
    return { loading: true, user: null, isAdmin: false, isSuper: false, status: null };
  });

  useEffect(() => {
    if (!firebaseConfigured) {
      setState(SIGNED_OUT);
      return;
    }
    // onIdTokenChanged: 로그인 전환뿐 아니라 2단계 인증 등록 후 토큰이 바뀔 때도 다시 판정한다.
    const unsub = onIdTokenChanged(auth, async (user) => {
      if (!user) {
        cachedState = null;
        setState(SIGNED_OUT);
        return;
      }
      let resolved: Resolved;
      try {
        resolved = await resolveStatus(user);
      } catch {
        resolved = { status: "not-admin", isSuper: false };
      }
      cachedState = { uid: user.uid, user, ...resolved };
      const ok = resolved.status === "ok";
      setState({ loading: false, user, isAdmin: ok, isSuper: ok && resolved.isSuper, status: resolved.status });
    });
    return unsub;
  }, []);

  return state;
}
