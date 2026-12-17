"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, firebaseConfigured } from "@/lib/firebase/client";
import { listAdvancedApplicationsForStudent } from "@/lib/firestore/advancedApplications";
import { getMyBankAccount } from "@/lib/firestore/bankAccounts";
import { getConversionSettings } from "@/lib/firestore/conversionSettings";
import { listEligibilityChecksForStudent } from "@/lib/firestore/eligibilityChecks";
import { computeStudentSummary, listApplicationsForStudent } from "@/lib/firestore/mileageApplications";
import { getProgramsByIds, listMyProgramApplications } from "@/lib/firestore/programs";
import { listAdvancedPaymentsForStudent } from "@/lib/firestore/scholarshipPayments";
import { getCurrentSemester } from "@/lib/firestore/semesters";
import { getMyContact } from "@/lib/firestore/studentContacts";
import type {
  AdvancedApplication,
  ConversionSettings,
  EligibilityCheck,
  MileageApplication,
  Program,
  ProgramApplication,
  ScholarshipPayment,
  Semester,
  Student,
  StudentBankAccount,
  StudentContact,
  StudentMileageSummary,
} from "@/types/models";

export interface StudentConsoleData {
  currentSemester: Semester | null;
  summary: StudentMileageSummary;
  applications: MileageApplication[];
  advanced: AdvancedApplication[];
  advancedPayments: ScholarshipPayment[];
  eligibilityChecks: EligibilityCheck[];
  programApps: ProgramApplication[];
  programs: Record<string, Program | null>;
  settings: ConversionSettings | null;
  bankAccount: StudentBankAccount | null;
  contact: StudentContact | null;
}

interface StudentConsoleValue {
  student: Student;
  isPreview: boolean;
  /** null = 아직 불러오는 중(또는 실패 — error 참고) */
  data: StudentConsoleData | null;
  error: boolean;
  /** 신청·취소 뒤에 내역을 다시 불러온다. 불러오는 동안 화면은 이전 내용을 유지한다. */
  reload: () => void;
  setBankAccount: (next: StudentBankAccount) => void;
  setContact: (next: StudentContact) => void;
}

const StudentConsoleContext = createContext<StudentConsoleValue | null>(null);

export function useStudentConsole(): StudentConsoleValue {
  const value = useContext(StudentConsoleContext);
  if (!value) throw new Error("useStudentConsole은 /mypage 레이아웃 안에서만 쓸 수 있습니다.");
  return value;
}

async function loadConsoleData(student: Student, isPreview: boolean): Promise<StudentConsoleData> {
  const [semester, applications, advanced, eligibilityChecks, settings, bankAccount, contact, programApps, payments] =
    await Promise.all([
      getCurrentSemester(),
      listApplicationsForStudent(student.studentId),
      listAdvancedApplicationsForStudent(student.studentId),
      listEligibilityChecksForStudent(student.studentId),
      getConversionSettings(),
      isPreview ? null : getMyBankAccount(student.studentId),
      // 전화번호·프로그램 신청 내역·장학금 지급 기록은 부가 정보라 조회에 실패해도 화면 전체를 막지 않는다.
      isPreview ? null : getMyContact(student.studentId).catch(() => null),
      isPreview ? [] : listMyProgramApplications(student.studentId).catch((): ProgramApplication[] => []),
      listAdvancedPaymentsForStudent(student.studentId).catch((): ScholarshipPayment[] => []),
    ]);
  const [summary, programs] = await Promise.all([
    computeStudentSummary(student, semester?.name),
    getProgramsByIds(programApps.map((a) => a.programId)).catch((): Record<string, Program | null> => ({})),
  ]);
  return {
    currentSemester: semester,
    summary,
    applications,
    advanced,
    advancedPayments: [...payments].sort((a, b) => a.paidAt - b.paidAt),
    eligibilityChecks,
    programApps,
    programs,
    settings,
    bankAccount,
    contact,
  };
}

/** 메인에 다녀와도 빈 화면 없이 바로 보이도록 마지막으로 불러온 내용을 같은 탭 메모리에만 들고 있는다.
 *  다시 들어오면 이 내용을 먼저 보여주고 최신 내용으로 바꾼다. 학생이 다르면 쓰지 않는다. */
let lastLoaded: { key: string; data: StudentConsoleData } | null = null;

// 공용 PC에 개인정보가 남지 않게, 로그아웃하면(다른 탭에서 한 경우·세션이 끊긴 경우 포함) 바로 지운다.
if (firebaseConfigured && typeof window !== "undefined") {
  onAuthStateChanged(auth, (user) => {
    if (!user) lastLoaded = null;
  });
}

/** 마이페이지 콘솔의 화면들이 함께 쓰는 학생 데이터. 레이아웃에 있어서 메뉴를 옮겨 다녀도 다시 불러오지 않는다. */
export function StudentConsoleProvider({
  student,
  isPreview,
  children,
}: {
  student: Student;
  isPreview: boolean;
  children: React.ReactNode;
}) {
  const cacheKey = `${student.studentId}:${isPreview}`;
  const [data, setData] = useState<StudentConsoleData | null>(() => (lastLoaded?.key === cacheKey ? lastLoaded.data : null));
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadConsoleData(student, isPreview)
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setError(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [student, isPreview, version]);

  useEffect(() => {
    if (data && auth.currentUser) lastLoaded = { key: cacheKey, data };
  }, [data, cacheKey]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const setBankAccount = useCallback(
    (bankAccount: StudentBankAccount) => setData((prev) => prev && { ...prev, bankAccount }),
    []
  );
  const setContact = useCallback((contact: StudentContact) => setData((prev) => prev && { ...prev, contact }), []);

  const value = useMemo(
    () => ({ student, isPreview, data, error, reload, setBankAccount, setContact }),
    [student, isPreview, data, error, reload, setBankAccount, setContact]
  );
  return <StudentConsoleContext.Provider value={value}>{children}</StudentConsoleContext.Provider>;
}
