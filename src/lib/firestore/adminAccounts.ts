import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase/client";

/** 관리자 계정·허용 IP 관리(최고 관리자 전용). 모든 권한 확인은 Cloud Functions(requireSuperAdmin)가 한다. */

export interface AdminAccount {
  uid: string;
  email: string | null;
  name: string | null;
  role: "super" | "staff";
  disabled: boolean;
  mfaEnrolled: boolean;
  lastSignInAt: string | null;
  createdAt: string | null;
}

export interface AdminSignInLog {
  email: string | null;
  ip: string | null;
  allowed: boolean;
  at: string | null;
}

export interface AdminAccessConfig {
  allowedIps: string[];
  myIp: string;
  logs: AdminSignInLog[];
}

const listFn = httpsCallable<void, { accounts: AdminAccount[] }>(functions, "listAdminAccounts");
const createFn = httpsCallable<{ email: string; name: string }, { uid: string; emailSent: boolean }>(
  functions,
  "createAdminAccount"
);
const resendFn = httpsCallable<{ uid: string }, { ok: boolean }>(functions, "resendAdminSetupEmail");
const disableFn = httpsCallable<{ uid: string; disabled: boolean }, { ok: boolean }>(functions, "setAdminDisabled");
const resetMfaFn = httpsCallable<{ uid: string }, { ok: boolean }>(functions, "resetAdminMfa");
const deleteFn = httpsCallable<{ uid: string }, { ok: boolean }>(functions, "deleteAdminAccount");
const accessFn = httpsCallable<void, AdminAccessConfig>(functions, "getAdminAccessConfig");
const setIpsFn = httpsCallable<{ ips: string[] }, { allowedIps: string[]; cloudflareSynced: boolean }>(
  functions,
  "setAdminAllowedIps"
);

export async function listAdminAccounts(): Promise<AdminAccount[]> {
  return (await listFn()).data.accounts;
}

export async function createAdminAccount(email: string, name: string) {
  return (await createFn({ email, name })).data;
}

export async function resendAdminSetupEmail(uid: string) {
  await resendFn({ uid });
}

export async function setAdminDisabled(uid: string, disabled: boolean) {
  await disableFn({ uid, disabled });
}

export async function resetAdminMfa(uid: string) {
  await resetMfaFn({ uid });
}

export async function deleteAdminAccount(uid: string) {
  await deleteFn({ uid });
}

export async function getAdminAccessConfig(): Promise<AdminAccessConfig> {
  return (await accessFn()).data;
}

/** Firebase 허용 목록을 저장하고 Cloudflare WAF 목록도 맞춘다. cloudflareSynced가 false면 관리자 페이지가
 *  Cloudflare에서 막힐 수 있다(로그인 자체는 Firebase 목록 기준). */
export async function setAdminAllowedIps(ips: string[]): Promise<{ allowedIps: string[]; cloudflareSynced: boolean }> {
  return (await setIpsFn({ ips })).data;
}
