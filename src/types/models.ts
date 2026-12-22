export type ActivityGroup =
  | "AI기반참여"
  | "역량향상"
  | "실전경험"
  | "성과창출"
  | "봉사"
  | "기타";

export const ACTIVITY_GROUPS: ActivityGroup[] = [
  "AI기반참여",
  "역량향상",
  "실전경험",
  "성과창출",
  "봉사",
  "기타",
];

export type ApplicationStatus = "검토중" | "승인" | "반려";

/** 방문자 통계 → visitStats/{yyyy-MM-dd} */
export interface VisitStat {
  date: string;
  count: number;
}

/** 학생명단 시트 → students/{studentId} */
export interface Student {
  studentId: string;
  name: string;
  department: string;
  /** 참여학과여부(Y/N) — 인공지능공학전공·전기공학전공·전자공학전공만 Y */
  isParticipating: boolean;
  /** 최초 비밀번호(00000000) 그대로 쓰고 있어 강제 변경이 필요한 상태인지 */
  mustChangePassword?: boolean;
  /** 이 학번의 본인으로 인정하는 Firebase Auth 계정 uid — Cloud Function·스크립트만 기록한다. */
  authUid?: string;
  /** 마지막 비밀번호 변경 시각(초). 이보다 먼저 로그인한 세션은 규칙·함수에서 거부된다. */
  passwordChangedAt?: number;
  /** 학생이 등록 화면에서 직접 등록한 문서인지(관리자 명단과 구분) */
  selfRegistered?: boolean;
  /** 학번@s.scnu.ac.kr 대신 쓰는 학교 메일 로그인 아이디(예: tetelong@s.scnu.ac.kr). 없으면 학번 메일. */
  loginEmail?: string;
  /** 실제 학생이 아니라 화면 확인용으로 만든 테스트 계정 — true면 학생 관리
   *  목록·마일리지 순위, 일괄지급 대상, 지급 관리 목록에서 기본적으로
   *  제외된다({@link listAllStudents}의 includeTestAccounts 옵션 참고). */
  isTestAccount?: boolean;
}

/**
 * 마일리지/중고급 이수를 학기 단위로 끊어 관리하기 위한 학기 정의.
 * mileageApplyStart~mileageApplyEnd 사이에만 마일리지 신청을 받는다.
 */
export interface Semester {
  id: string;
  name: string; // 예: "2026-2학기"
  isCurrent: boolean;
  mileageApplyStart: number | null; // epoch ms
  mileageApplyEnd: number | null;
}

/** 마일리지 점수표(활동기준) → activityStandards/{id}. 관리자 "마일리지 점수표" 화면에서 고친다. */
export interface ActivityStandard {
  id: string;
  category: ActivityGroup;
  activityName: string;
  mileage: number;
  requiredDocs: string;
  /** 같은 구분 안에서의 표시 순서 — 이 필드가 생기기 전 문서에는 없다(그때는 활동명 순). */
  order?: number;
  /** 홈 점수표에 점수 대신 보여줄 문구 (예: "최대 20점"). 비우면 "{mileage}점". */
  scoreText?: string;
  /** 숨김 — 홈 점수표·학생 신청·프로그램 작성 화면에서 빠지고, 점수 색인에도 넣지 않아 학생이 신청할 수 없다.
   *  관리자 일괄지급 화면에는 "숨김" 표시와 함께 남는다. 이 필드가 생기기 전 문서에는 없다(= 보임). */
  hidden?: boolean;
}

/** 신청내역(+일괄부여 병합) 시트 → mileageApplications/{id} */
export interface MileageApplication {
  id: string;
  appliedAt: number; // epoch ms
  studentId: string;
  studentName: string;
  category: ActivityGroup;
  activityName: string;
  mileage: number;
  evidenceFileUrl?: string;
  /** 학생이 신청 시 적는 세부 내용(어떤 활동에 대한 신청인지) — 이 필드 도입 전 신청 건에는 없다. */
  details?: string;
  status: ApplicationStatus;
  processedAt?: number;
  note?: string;
  /** self: 학생이 직접 신청, bulk: 사업단 일괄부여 */
  source: "self" | "bulk";
  /** 신청 당시의 학기 (semesters.name) — 과거 데이터는 없을 수 있다. */
  semester?: string;
  /** 장학금(환산금액) 지급 완료 여부 — status와 별개로 관리자가 표시한다. */
  paid?: boolean;
  paidAt?: number;
  /** 이미 승인된 마일리지를 관리자가 회수했는지 여부. status는 "승인"으로 그대로
   *  두고 recalled 플래그만 세운다 — 승인 이력 자체는 남기되, 회수된 건은
   *  합계(승인 마일리지 총점) 계산에서만 제외한다. (예: 중고급 이수 신청 시
   *  이미 지급된 마일리지를 회수해야 하는 경우) */
  recalled?: boolean;
  recalledAt?: number;
  recallReason?: string;
}

/** 중고급 이수 신청에서 학생이 선택하는 신청 등급. 등급별 이수기준이 다르다
 *  (중급: 중급 교과목 2과목 + 몰입형 1과목 + 비교과 참여 1회 / 고급도 동일 구조,
 *  교과목만 고급 교과목으로 대체). */
export type CompletionLevel = "중급" | "고급";

/**
 * 중고급 이수 신청에서 학생이 고르는 트랙(코어 AI 이매지니어 등) 정의. 트랙별로
 * 등급(중급/고급)에 따라 선택 가능한 이수 교과목 목록이 달라진다. 관리자가
 * /admin/advanced-tracks에서 추가·수정·삭제한다. → advancedTracks/{id}
 */
export interface AdvancedTrack {
  id: string;
  label: string;
  summary: string;
  order: number;
  subjectsByLevel: Record<CompletionLevel, string[]>;
  /** 이 트랙을 신청할 수 있는 참여학과 — PARTICIPATING_DEPARTMENTS 중 하나로,
   *  이수요건 확인·중고급 이수 신청 화면에서 로그인한 학생의 학과와 일치하는
   *  트랙만 선택지로 보여주는 데 쓰인다. */
  eligibleDepartment: string;
}

export type YesNo = "Y" | "N";

export const EDUCATION_PROGRAMS = ["AI Beginner", "AI Growing", "AI Advanced", "AI-Bridge Professional"] as const;
export type EducationProgram = (typeof EDUCATION_PROGRAMS)[number];

/**
 * 이수 교과목의 이수 학기 목록 (예: "2026학년도 제1학기"). 관리자가 /admin/semesters에서
 * 추가·삭제·순서 변경한다. → completionSemesters/{id}
 */
export interface CompletionSemesterOption {
  id: string;
  name: string;
  order: number;
  /** 사업단이 2026년도부터 운영되어, 이수 교과목 2과목 중 최소 1과목은 이 학기
   *  이후(2026학년도 1학기~)여야 한다는 규칙을 검증하는 데 쓰는 플래그. 관리자가
   *  /admin/semesters의 "중고급 이수 학기" 탭에서 학기별로 켜고 끈다. */
  isFrom2026H1Onward?: boolean;
  /** 이 학기의 종강일(epoch ms) — 중고급 이수 신청(apply-advanced)은 이수를 완료한
   *  내역으로만 신청해야 하므로, 이 날짜가 지난(현재 시각 ≥ concludeDate) 학기만
   *  이수 교과목의 이수 학기로 고를 수 있다. 반면 이수요건 확인(eligibility-check)은
   *  "이번 학기에 들을 예정" 같은 계획도 허용하므로 종강일과 상관없이 전체 학기를
   *  다 보여준다. 관리자가 /admin/semesters의 "중고급 이수 학기" 탭에서 설정한다. */
  concludeDate?: number | null;
}

/**
 * 몰입형 교과목의 이수 학기 목록 (예: "2026학년도 여름 학기"). 규칙적인 학기 단위가 아니라
 * 방학 중 진행되는 부트캠프라 별도 목록으로 관리한다. 관리자가 /admin/semesters에서
 * 추가·삭제·순서 변경한다. → immersiveSemesters/{id}
 */
export interface ImmersiveSemesterOption {
  id: string;
  name: string;
  order: number;
}

/**
 * 몰입형 교과목명 목록 (예: "메가존클라우드부트캠프1"). 트랙별 이수 교과목(advancedTracks)과
 * 마찬가지로 학생이 신청서에서 고르는 실제 교과목 옵션이라 관리자가 /admin/advanced-tracks에서
 * 추가·삭제·순서 변경한다. → immersiveSubjects/{id}
 */
export interface ImmersiveSubjectOption {
  id: string;
  name: string;
  order: number;
}

/**
 * 중고급 이수 신청(AdvancedApplication.targetSemester)에서 고르는 "신청 학기" 목록
 * (예: "2026학년도 제1학기"). 마일리지는 연 단위(semesters 컬렉션, 예: "2026년도")로 신청을
 * 받지만 중고급 이수는 학기 단위로 따로 받기 때문에 별도 목록으로 관리한다. 관리자가
 * /admin/semesters에서 추가·삭제·순서 변경한다. → advancedTargetSemesters/{id}
 */
export interface AdvancedTargetSemesterOption {
  id: string;
  name: string;
  order: number;
  /** 신청 마감 시각(epoch ms, 마감일 23:59:59). 지나면 학생이 이 학기로 중고급 이수 신청·
   *  이수요건 확인을 할 수 없다. null/없음이면 마감 없음. 관리자가 학기 관리에서 정한다. */
  applyEnd?: number | null;
}

/** 중고급 이수 신청의 교과목 1건(이수 교과목 또는 몰입형 교과목 공통 입력 단위). */
export interface CompletedSubjectEntry {
  program: EducationProgram;
  subjectName: string;
  completed: YesNo;
  /** 이수한 학기 — 이수 교과목은 completionSemesters, 몰입형 교과목은 immersiveSemesters
   *  목록에서 고른 학기 이름(예: "2026학년도 제1학기" / "2026학년도 여름 학기")이 들어간다.
   *  필드명은 과거 "YYYY-MM" 값(예: "2026-06")을 직접 입력받던 시절 이름을 그대로 쓰고 있다. */
  completedYearMonth: string;
}

/** 중고급이수신청 시트 → advancedApplications/{id} */
export interface AdvancedApplication {
  id: string;
  appliedAt: number;
  studentId: string;
  studentName: string;
  department: string;
  targetSemester: string; // 예: "2026-2학기"
  level: CompletionLevel;
  /** 이수기준상 등급별 교과목 2과목 */
  subjects: CompletedSubjectEntry[];
  /** 몰입형 교과목 1과목 (AI-Bridge Professional) */
  immersive: CompletedSubjectEntry;
  /** 비교과 참여 프로그램명 */
  nonCurricularProgram: string;
  /** 비교과 참여 연월, 예: "2026-07" */
  nonCurricularYearMonth: string;
  /** 고른 비교과 참여 기록(programApplications 문서 ID) — 본인의 지급완료 기록이어야 규칙을 통과한다.
   *  이 필드가 생기기 전(직접 입력하던 시절) 신청에는 없다. 참여 예정이면 "". */
  nonCurricularApplicationId?: string;
  /** 고른 비교과 인정 프로그램 ID (programs 문서) */
  nonCurricularProgramId?: string;
  /** 성적증명서(PDF) 첨부 다운로드 URL — 필수 */
  transcriptFileUrl: string;
  status: ApplicationStatus;
  processedAt?: number;
  note?: string;
}

export type EligibilityCheckStatus = "검토중" | "충족" | "미충족";

/** 이수요건 확인의 세부 항목별 판정 상태 (전체 status와 같은 값 집합을 쓴다). */
export type CriterionStatus = "검토중" | "충족" | "미충족";

/**
 * 이수요건 확인의 세부 항목별 판정. 관리자가 이수 교과목1·이수 교과목2·몰입형
 * 교과목·비교과 프로그램을 각각 따로 충족/미충족으로 표시하면, 전체
 * {@link EligibilityCheck.status}는 넷 다 충족일 때만 충족으로, 하나라도
 * 미충족이면 미충족으로 자동 계산된다 (둘 다 아니면 검토중) —
 * `computeOverallEligibilityStatus`(lib/firestore/eligibilityChecks.ts) 참고.
 */
export interface EligibilityCriteria {
  subject1: CriterionStatus;
  subject2: CriterionStatus;
  immersive: CriterionStatus;
  nonCurricular: CriterionStatus;
}

/**
 * 중고급 이수 신청(실제 장학금 신청, {@link AdvancedApplication})을 넣기 전에
 * 이수요건이 성립하는지 미리 확인받는 신청. 성적증명서 첨부·비교과 참여
 * 입력까지 실제 신청과 동일하게 받는다 (비교과는 이미 참여한 이력 또는 참여
 * 예정 중 하나를 고른다). 관리자가 항목별로 충족/미충족을 매겨 전체 판정이
 * 정해지며, 학생은 /mypage에서 전체 결과와 항목별 결과를 모두 확인할 수 있다.
 * "충족" 신청은 /apply-advanced에서 "신청하러가기"로 넘어가면 비교과를 뺀
 * 나머지 입력값(성적증명서 포함)이 그대로 채워진다. → eligibilityChecks/{id}
 */
export interface EligibilityCheck {
  id: string;
  appliedAt: number;
  studentId: string;
  studentName: string;
  department: string;
  targetSemester: string;
  level: CompletionLevel;
  /** 이수기준상 등급별 교과목 2과목 — 2개 중 최소 1개는 completionSemesters에서
   *  isFrom2026H1Onward로 표시된 학기여야 한다 (제출 시 클라이언트에서 검증). */
  subjects: CompletedSubjectEntry[];
  /** 몰입형 교과목 1과목 (AI-Bridge Professional) */
  immersive: CompletedSubjectEntry;
  /** 비교과 프로그램이 아직 참여 전(예정)인지 — false면 이미 참여한 이력이고
   *  nonCurricularYearMonth에 실제 참여한 연월이 들어있다. */
  nonCurricularPlanned: boolean;
  /** 참여(예정) 비교과 프로그램명 — 항상 필수. */
  nonCurricularProgram: string;
  /** 비교과 프로그램 참여 연월 — nonCurricularPlanned가 false(이미 참여)일 때만
   *  필수로 채워지고, true(참여 예정)일 때는 빈 문자열이다. */
  nonCurricularYearMonth: string;
  /** 고른 비교과 참여 기록(programApplications 문서 ID) — 본인의 지급완료 기록이어야 규칙을 통과한다.
   *  이 필드가 생기기 전(직접 입력하던 시절) 신청에는 없다. 참여 예정이면 "". */
  nonCurricularApplicationId?: string;
  /** 고른 비교과 인정 프로그램 ID (programs 문서) */
  nonCurricularProgramId?: string;
  /** 성적증명서(PDF) 첨부 다운로드 URL — 필수. "신청하러가기"로 실제 중고급
   *  이수 신청으로 넘어갈 때 재업로드 없이 그대로 재사용된다. */
  transcriptFileUrl: string;
  /** 세부 항목별 판정 — {@link EligibilityCriteria} */
  criteria: EligibilityCriteria;
  status: EligibilityCheckStatus;
  processedAt?: number;
  /** 관리자가 남기는 참고 메모 — 특정 세부 항목이 아니라 신청 전체에 대한
   *  보충 설명이며, 학생에게도 노출된다. */
  note?: string;
}

/** 중고급이수자명단 시트 → advancedRecipients/{id} */
export interface AdvancedRecipient {
  id: string;
  studentId: string;
  name: string;
  department: string;
  paidSemester: string;
  scholarshipAmount: number;
  isPaid: boolean;
  paidDate?: number;
  note?: string;
}

/** 이수과목마스터 시트 → subjectMaster/{id} */
export interface SubjectMasterEntry {
  id: string;
  department: string;
  subjectName: string;
}

/** 환산설정 시트 → conversionSettings/current (싱글턴 문서) */
export interface ConversionSettings {
  isFinalized: boolean;
  conversionRate: number | null;
  totalBudget: number | null;
  headcount: number | null;
  finalizedAt: number | null;
  appliedSemester: string | null;
}

/** 조회 페이지에서 학생별로 계산해서 보여주는 요약 (전체현황 시트를 대체하는 파생 뷰) */
export interface StudentMileageSummary {
  student: Student;
  approvedMileage: number;
  pendingCount: number;
  rejectedCount: number;
  totalApplications: number;
  semesterCap: number; // 참여학과 150만원 / 비참여학과 100만원
}

export const SEMESTER_CAP_PARTICIPATING = 1_500_000;
export const SEMESTER_CAP_NON_PARTICIPATING = 1_000_000;

/** 관리자가 직접(또는 일괄) 지급하는 마일리지 1건당 상한 — 자기신청 최댓값(50점)
 *  보다 넉넉히 잡되, 자릿수 오타(예: 500)로 인한 과다 지급 사고를 막기 위한
 *  화면단 안전장치다. */
export const MAX_ADMIN_MILEAGE_GRANT = 300;

/** 마일리지 신청 세부 내용 최대 글자 수 — firestore.rules의 상한과 맞춰둔다. */
export const MILEAGE_DETAILS_MAX_LENGTH = 500;

/** 중고급 이수 장학금은 등급·트랙과 무관하게 학기당 정액이다. */
export const ADVANCED_SCHOLARSHIP_AMOUNT = 1_500_000;

export type ScholarshipPaymentType = "mileage" | "advanced";

/**
 * 지급 관리 페이지에서 관리자가 학생별로 남기는 장학금 지급 완료 기록. 학번·학기·
 * 유형(마일리지/중고급 이수) 조합당 1건만 존재하도록 결정적 문서 ID
 * (`{type}_{semester}_{studentId}`)를 사용한다 — 다시 지급 처리하면 새로 만들지
 * 않고 금액만 덮어쓴다. → scholarshipPayments/{id}
 */
/** 이수증 → certificates/{serial}. 발급(번호 매기기)은 issueCertificates Cloud Function만 한다. */
export interface Certificate {
  /** 예: "2026-AIBC-0001" — 문서 ID와 같다. */
  serial: string;
  year: number;
  prefix: string;
  seq: number;
  studentId: string;
  name: string;
  /** 소속(학과) */
  department: string;
  /** 과정명(트랙, 예: "코어AI") */
  course: string;
  /** 이수연도(예: "2026년 1학기") */
  completionTerm: string;
  level: CompletionLevel;
  /** 발급일 "YYYY-MM-DD" */
  issueDate: string;
  /** 발급 근거가 된 중고급 이수 신청 학기(예: "2026학년도 제1학기") */
  sourceSemester: string;
  sourceKey: string;
  status: "발급" | "취소";
  revokedReason?: string;
  /** 관리자가 이 학생의 내려받기를 막았는지 */
  downloadBlocked: boolean;
  /** 이 시각(ms) 이후 내려받기만 횟수 제한에 센다 — 관리자의 "횟수 초기화" */
  countResetAt: number;
  downloadCount: number;
  lastDownloadedAt: number | null;
  createdAt: number;
}

export type CertificateLimitPeriod = "day" | "week" | "month" | "total" | "none";

export interface CertificateVerification {
  password: boolean;
  emailCode: boolean;
  phoneLast4: boolean;
  birthDate: boolean;
}

/** 이수증 설정 → certificateSettings/config */
export interface CertificateSettings {
  downloadEnabled: boolean;
  autoIssue: boolean;
  serialPrefix: string;
  verification: CertificateVerification;
  limit: { count: number; period: CertificateLimitPeriod };
  templateUpdatedAt?: number;
}

/** 이수증 내려받기 기록 → certificateDownloads/{id} */
export interface CertificateDownloadLog {
  id: string;
  serial: string;
  studentId: string;
  actor: "student" | "admin";
  uid: string;
  at: number;
  methods: (keyof CertificateVerification)[];
}

export interface ScholarshipPayment {
  id: string;
  studentId: string;
  studentName: string;
  semester: string;
  type: ScholarshipPaymentType;
  amount: number;
  paidAt: number; // epoch ms
}

/**
 * 학생이 장학금(마일리지/중고급 이수) 수령용으로 등록한 계좌 정보 → bankAccounts/{studentId}.
 * 계좌번호 원문은 Firestore에 저장하지 않는다 — Cloud Function이 서버에서만 들고 있는
 * 키로 암호화한 값(accountNumberEnc)만 저장하고, 클라이언트에는 마지막 4자리(표시용)만
 * 내려준다. 관리자가 지급 관리에서 엑셀로 내보낼 때만 Cloud Function이 복호화해서
 * 반환한다. Firestore 규칙상 이 컬렉션은 클라이언트 직접 쓰기가 항상 막혀 있고
 * (`allow write: if false`), 저장은 반드시 saveBankAccount Cloud Function을 통해서만
 * 이뤄진다 — 그래야 암호화 키가 클라이언트에 노출되지 않는다.
 */
export interface StudentBankAccount {
  studentId: string;
  bankName: string;
  accountHolder: string;
  /** 표시용 — 마지막 4자리만. 전체 계좌번호는 클라이언트에 내려가지 않는다. */
  accountNumberLast4: string;
  updatedAt: number;
}

/**
 * 학생이 마이페이지에서 등록한 휴대전화번호 → studentContacts/{studentId}.
 * StudentBankAccount와 마찬가지로 savePhoneNumber Cloud Function만 쓰며, 원문은
 * 암호화된 phoneEnc로만 저장되고 클라이언트에는 마스킹된 값만 내려간다.
 */
export interface StudentContact {
  studentId: string;
  /** 표시용 — "010-****-1234" 형태. */
  phoneMasked: string;
  updatedAt: number;
}

export const PARTICIPATING_DEPARTMENTS = [
  "인공지능공학전공",
  "전기공학전공",
  "전자공학전공",
];

export type QuickLinkIcon =
  | "newspaper"
  | "sparkles"
  | "book-open"
  | "graduation-cap"
  | "link"
  | "globe"
  | "megaphone"
  | "help-circle";

/** 화면 오른쪽에 떠있는 바로가기 메뉴 (PC 전용). 공개 읽기, 관리자만 쓰기. */
export interface QuickLink {
  id: string;
  label: string;
  url: string;
  icon: QuickLinkIcon;
  order: number;
  isActive: boolean;
}

/** 헤더 내비게이션의 메뉴 항목 1개 (드롭다운 안의 링크, 또는 items가 1개뿐인
 *  그룹의 단독 링크). */
export interface NavMenuItem {
  label: string;
  href: string;
}

/**
 * 헤더 상단 내비게이션 그룹. items가 1개면 드롭다운 없이 그룹 label을 눌러 바로
 * 이동하는 단독 링크로, 2개 이상이면 label을 눌렀을 때 펼쳐지는 드롭다운 메뉴로
 * 렌더링된다. 관리자가 /admin/menus에서 관리한다. → navMenuGroups/{id}
 */
export interface NavMenuGroup {
  id: string;
  label: string;
  order: number;
  items: NavMenuItem[];
}

/** 공지사항 → announcements/{id}. 공개 읽기, 관리자만 쓰기. */
export interface Announcement {
  id: string;
  title: string;
  content: string;
  createdAt: number; // epoch ms
  updatedAt?: number;
  /** 누적 조회수 — recordView Cloud Function만 올린다. 조회수 기능 전 공지는 필드가 없어 0부터 센다. */
  viewCount: number;
  /** 본문 위에 보이는 이미지(포스터 등) — 이 필드가 생기기 전 공지는 빈 배열로 읽는다. */
  images: ProgramFile[];
  /** 학생이 내려받는 첨부파일. */
  attachments: ProgramFile[];
}

/**
 * 학생명단에 없는 학생이 스스로 등록을 신청하는 요청. 관리자 승인 시
 * students/{studentId} 문서가 새로 생성된다. 승인 전까지는 비공개(관리자만 조회).
 */
export interface StudentRegistrationRequest {
  id: string;
  requestedAt: number;
  studentId: string;
  name: string;
  department: string;
  isParticipating: boolean;
  status: ApplicationStatus;
  processedAt?: number;
  note?: string;
}

/**
 * 학번 메일(학번@s.scnu.ac.kr)을 쓰지 않는 학생의 가입 신청 → emailAccountRequests/{uid}.
 * 신청할 때 학교 메일 인증과 비밀번호 설정을 마치고, 계정은 비활성 상태로 만들어진다 —
 * 관리자가 승인해야 로그인할 수 있다. Cloud Function만 쓰고 관리자만 읽는다.
 */
export interface EmailAccountRequest {
  id: string;
  uid: string;
  email: string;
  studentId: string;
  name: string;
  department: string;
  isParticipating: boolean;
  status: ApplicationStatus;
  requestedAt: number;
  processedAt?: number;
  note?: string;
}

/** 학생 등록 시도 결과 — created: 신규 등록 / existing: 같은 학번·이름의 기존 회원 /
 *  id-taken: 학번은 있는데 이름이 다름(등록 막음) / failed: 시스템 오류 */
export type StudentRegistrationResult = "created" | "existing" | "id-taken" | "failed";

/** 학생 등록 화면에서의 모든 시도 기록 → studentRegistrationLogs/{id} (registerStudent Cloud Function이 기록) */
export interface StudentRegistrationLog {
  id: string;
  createdAt: number;
  studentId: string;
  /** 학생이 입력한 이름 */
  name: string;
  department: string;
  isParticipating: boolean;
  result: StudentRegistrationResult;
  /** id-taken일 때, 그 학번으로 이미 등록돼 있던 이름 */
  registeredName?: string;
}

/**
 * 사업단 개인정보 처리 동의를 완료한 학생 명단 → privacyConsents/{studentId}.
 * 문서가 존재한다는 사실 자체가 "동의 완료"를 뜻한다(별도 boolean 필드 없음).
 * 로그인 없이도 본인이 학번+이름으로 동의 여부를 바로 확인할 수 있어야 해서
 * students 컬렉션과 동일하게 단건 조회(get)는 공개, 목록 조회(list)·쓰기는
 * 관리자만 허용한다 — firestore.rules 참고. 관리자가 /admin/privacy-consents에서
 * 엑셀 일괄 등록 또는 개별 추가로 관리한다.
 */
export interface PrivacyConsent {
  studentId: string;
  name: string;
  /** 학생이 실제로 개인정보 이용 동의서에 서명한 날짜 — 시스템에 등록한 시각이
   *  아니라 관리자가 등록할 때 직접 지정하는 값이다(기본값: 오늘). */
  consentedAt: number;
  /** "manual"(관리자가 직접 추가) | "excel"(엑셀 일괄 등록) — 출처 참고용 */
  source: "manual" | "excel";
}

/** 트랙별 이수 과목 체크리스트 1건 — 관리자가 신청서 제출과 무관하게 학생이
 *  실제로 해당 교과목을 이수했는지 수기로 확인해 표시한다. semester는 완료로
 *  체크할 때 고른 이수 학기(completionSemesters 이름)이며, 미완료 상태거나
 *  완료지만 학기를 아직 안 골랐으면 null이다. */
export interface SubjectCompletionRecord {
  trackId: string;
  trackLabel: string;
  level: CompletionLevel;
  subjectName: string;
  completed: boolean;
  semester: string | null;
  updatedAt: number;
}

/**
 * 참여학과 학생의 트랙별 이수 과목 체크 현황 → trackCompletions/{studentId}.
 * 관리자가 /admin/students/{studentId}에서 학생의 학과에 맞는 트랙(advancedTracks)의
 * 중급/고급 교과목별로 이수 여부·이수 학기를 직접 체크하면 이 문서의 records 맵에
 * 저장된다. 키는 `${trackId}__${level}__${subjectName}`. 학생은 /mypage에서 읽기
 * 전용으로 본인 현황만 확인할 수 있다.
 */
export interface StudentTrackCompletion {
  studentId: string;
  records: Record<string, SubjectCompletionRecord>;
  updatedAt: number;
}

/**
 * 이수 과목 체크 화면에 새로 확인할 내용이 있음을 알리는 전역 버전(싱글턴) →
 * notificationSettings/trackCompletion. 관리자가 최초 기능 출시, 또는 학기가
 * 지나 이수 현황을 갱신했을 때 이 버전을 올리면, 자신이 마지막으로 확인한 버전
 * ({@link TrackCompletionAck}) 보다 큰 참여학과 학생 전원의 마이페이지에 빨간
 * 점이 다시 표시된다.
 */
export interface TrackCompletionNotification {
  version: number;
  updatedAt: number;
}

/** 학생이 이수 과목 체크 화면을 마지막으로 확인한 버전 → trackCompletionAcks/{studentId}.
 *  민감정보가 없어 본인이 직접 쓴다(로그인한 본인 문서에만 쓰기 허용). */
export interface TrackCompletionAck {
  studentId: string;
  seenVersion: number;
  updatedAt: number;
}

/** 마일리지 프로그램 게시글의 참여 단위 (참고: 진로취업포털 비교과 프로그램 "팀 구분"). */
export type ProgramTeamType = "개인" | "팀";

export const PROGRAM_TYPE_SUGGESTIONS = ["교육프로그램", "특강", "경진대회", "캠프", "멘토링", "취업프로그램", "기타"];

/**
 * 프로그램 게시글의 회차 1건. 회차마다 신청기간·진행기간·정원·지급 마일리지가 따로 있다.
 * Firestore에는 programs/{id}.sessions 맵({sessionId: ...})으로 저장되며, 시각 값은 규칙이
 * request.time과 비교할 수 있도록 Timestamp로 저장된다 (화면에서는 epoch ms로 변환해 쓴다).
 * 신청 인원은 programs/{id}/counters/{sessionId}.count에 따로 둔다 — 정원 초과를
 * Firestore 규칙으로 막기 위해서다.
 */
export interface ProgramSession {
  id: string;
  round: number;
  /** 년도 (예: "2026") */
  year: string;
  /** 대상 학년 (예: "전체", "3~4학년") */
  grade: string;
  applyStart: number;
  applyEnd: number;
  runStart: number;
  runEnd: number;
  /** null이면 정원 제한 없음 */
  capacity: number | null;
  /** 홈페이지 밖(현장·전화 등)에서 따로 받은 신청 인원 — 신청 인원에 더해 정원을 차지한다 */
  externalCount: number;
  /** 프로그램 종료 후 지급 요건 충족자에게 지급할 마일리지 (0이면 지급 없음) */
  mileage: number;
}

export interface ProgramFile {
  name: string;
  url: string;
  /** Storage 경로 — 삭제 시 사용 */
  path: string;
}

/** 신청 설문 문항 유형 (구글폼의 단답형/장문형/객관식/체크박스/드롭다운/날짜). */
export type ProgramQuestionType = "short" | "long" | "single" | "multiple" | "dropdown" | "date";

export const PROGRAM_QUESTION_TYPE_LABELS: Record<ProgramQuestionType, string> = {
  short: "단답형",
  long: "장문형",
  single: "객관식 (하나 선택)",
  multiple: "체크박스 (여러 개 선택)",
  dropdown: "드롭다운",
  date: "날짜",
};

/** 보기 목록이 있는 문항 유형 */
export const PROGRAM_CHOICE_QUESTION_TYPES: ProgramQuestionType[] = ["single", "multiple", "dropdown"];

/**
 * 관리자가 게시글마다 선택적으로 붙이는 신청 설문 문항. 학생은 신청 창에서 기본 신청 양식
 * 아래에 이어서 답하고, 답은 ProgramApplication.answers[문항 id]에 저장된다. 문항 id는
 * 수정해도 바뀌지 않으므로 제목·보기를 고쳐도 기존 응답이 그대로 연결된다.
 */
export interface ProgramQuestion {
  id: string;
  type: ProgramQuestionType;
  title: string;
  /** 문항 아래 작은 글씨로 보여줄 설명 */
  description: string;
  required: boolean;
  /** 객관식·체크박스·드롭다운의 보기 */
  options: string[];
}

/** 설문 응답 값 — 체크박스는 고른 보기 목록, 나머지는 문자열 (날짜는 "YYYY-MM-DD"). */
export type ProgramAnswer = string | string[];

/** 마일리지 프로그램 게시글 → programs/{id}. 공개(isPublished)된 글만 학생에게 보인다. */
export type ApplicationFileType = "pdf" | "hwp" | "word" | "excel" | "image";

export interface Program {
  id: string;
  title: string;
  teamType: ProgramTeamType;
  /** 프로그램 구분 (교육프로그램/특강 등 자유 입력) */
  programType: string;
  /** 지급 마일리지가 속하는 마일리지 활동 영역 */
  category: ActivityGroup;
  /** 비교과 프로그램으로 인정되는 프로그램인지 — 관리자가 글 작성 시 체크한다. */
  isNonCurricular: boolean;
  /** 담당부서 */
  department: string;
  /** 대상 (예: "참여학과 재학생") */
  target: string;
  content: string;
  /** 본문 위에 보여줄 이미지 */
  images: ProgramFile[];
  attachments: ProgramFile[];
  /** 신청 시 신청서 파일 첨부를 필수로 받을지 */
  requireApplicationFile: boolean;
  /** 신청서 첨부 안내 문구 */
  applicationFileGuide: string;
  /** 신청서로 받을 파일 형식 — 비어 있으면 형식 제한 없음. */
  applicationFileTypes: ApplicationFileType[];
  /** 신청 설문 문항 (선택 사항 — 비어 있으면 기본 신청 양식만 받는다) */
  formQuestions: ProgramQuestion[];
  /** 외부인(비로그인) 신청을 받는 프로그램인지. 재학생 로그인 신청과는 별개의 경로다. */
  allowExternal: boolean;
  /** 외부인 신청 창 위에 보여줄 안내 문구 (대상·준비물 등) */
  externalGuide: string;
  /** 외부인 신청 양식의 "신청 경로" 보기 — 비어 있으면 자유 입력으로 받는다. */
  externalRouteOptions: string[];
  /** 외부인 신청 때만 받는 추가 질문 (이름·연락처·이메일·신청 경로는 항상 받는다) */
  externalQuestions: ProgramQuestion[];
  isPublished: boolean;
  viewCount: number;
  sessions: ProgramSession[];
  createdAt: number;
  updatedAt?: number;
}

/**
 * 신청 → (관리자) 확정/반려 → 프로그램 종료 후 (관리자) 지급완료(마일리지 지급) / 미지급(중도이탈 등, 사유 필수).
 * 신청만으로 마일리지가 지급되지 않는다 — 지급완료·미지급 처리는 회차 진행 종료 이후에만 할 수 있다.
 */
export type ProgramApplicationStatus = "신청" | "확정" | "반려" | "지급완료" | "미지급";

/** 정원에 포함되는(자리를 차지하는) 신청 상태 — 반려만 자리를 돌려준다. */
export const PROGRAM_SEAT_STATUSES: ProgramApplicationStatus[] = ["신청", "확정", "지급완료", "미지급"];

/**
 * 프로그램 신청 1건 → programApplications/{programId}_{sessionId}_{studentId}.
 * 문서 ID를 결정적으로 만들어 같은 회차 중복 신청을 규칙 차원에서 막는다.
 */
export interface ProgramApplication {
  id: string;
  programId: string;
  programTitle: string;
  teamType: ProgramTeamType;
  sessionId: string;
  sessionRound: number;
  studentId: string;
  studentName: string;
  department: string;
  /** 화면 표시용 마스킹 값 (010-****-5678, ab***@s.scnu.ac.kr). 연락처·이메일·팀원·설문 응답 원문은 서버에
   *  보호 저장돼 있고 관리자가 revealProgramApplicants로 열람할 때만 받는다. */
  phoneMasked?: string;
  emailMasked?: string;
  /** 예전 방식(평문) 문서에만 남아 있는 값 — secureLegacyProgramApplications가 옮기면 사라진다. */
  phone?: string;
  email?: string;
  teamMembers?: string;
  answers?: Record<string, ProgramAnswer>;
  teamName: string;
  applicationFileUrl: string;
  applicationFileName: string;
  privacyAgreed: boolean;
  status: ProgramApplicationStatus;
  appliedAt: number;
  processedAt?: number;
  note?: string;
  mileageGranted?: boolean;
  mileageGrantedAt?: number;
  /** 실제 지급한 점수 — 참여율 등에 따라 관리자가 회차 기본 점수와 다르게 줄 수 있다.
   *  이 값이 생기기 전에 지급된 문서에는 없으므로, 없으면 회차 기본 점수로 본다. */
  mileageGrantedAmount?: number;
}

/** 지급된 프로그램 마일리지 점수 — 지급 당시 기록한 점수, 없으면(예전 문서) 회차 기본 점수. */
export function grantedProgramMileage(app: ProgramApplication, session: ProgramSession | undefined): number {
  if (!app.mileageGranted) return 0;
  return app.mileageGrantedAmount ?? session?.mileage ?? 0;
}

/** 외부인 신청 상태 — 외부인에게는 마일리지가 없어서 신청 → 확정/반려만 있다. */
export type ExternalApplicationStatus = "신청" | "확정" | "반려";

export const EXTERNAL_SEAT_STATUSES: ExternalApplicationStatus[] = ["신청", "확정"];

/** 외부인 신청 경로 중 항상 맨 앞에 들어가는 고정 보기. 이 경로로 신청한 사람은 서명부 소속 칸에 이 이름이 적히고,
 *  서명부를 따로 뽑을 수도 있다. 서버(functions/src/externalValidation.ts)에도 같은 값이 있다 — 바꾸면 둘 다 바꿀 것. */
export const BOOTCAMP_ROUTE = "청년도약인재양성부트캠프";

export const DEFAULT_EXTERNAL_ROUTE_OPTIONS = [BOOTCAMP_ROUTE, "학교 홈페이지", "SNS(인스타그램 등)", "지인 추천", "포스터·현수막", "기타"];

/** 신청 화면에 실제로 보여줄 경로 보기 — 고정 보기를 맨 앞에 넣고, 관리자가 보기를 비워 뒀으면 "기타(직접 입력)"를 붙인다.
 *  (이전 프로그램에 저장된 보기 목록에도 고정 보기가 자동으로 들어간다.) */
export function externalRouteChoices(options: string[]): string[] {
  const rest = options.filter((o) => o !== BOOTCAMP_ROUTE);
  return [BOOTCAMP_ROUTE, ...(rest.length > 0 ? rest : ["기타"])];
}

/**
 * 외부인(비로그인) 프로그램 신청 1건 → externalProgramApplications/{id}.
 * 클라이언트는 이 컬렉션에 쓸 수 없고 submitExternalApplication Cloud Function만 만든다.
 * 관리자만 읽을 수 있고, 연락처·이메일·팀원·추가 질문 응답은 암호문(privateEnc)으로만 저장된다. 조회 비밀번호 해시는 externalApplicantSecrets/{id}에 따로 둬서
 * 관리자 화면으로도 내려가지 않는다. lookupKey는 이름+전화번호의 HMAC(조회용, 원문 복원 불가).
 */
export interface ExternalProgramApplication {
  id: string;
  programId: string;
  programTitle: string;
  sessionId: string;
  sessionRound: number;
  name: string;
  /** 화면 표시용 마스킹 값 (010-****-5678). 원문은 암호화돼 있어 revealExternalApplicants로만 받는다. */
  phoneMasked: string;
  /** 화면 표시용 마스킹 값 (ab***@naver.com) */
  emailMasked: string;
  /** 신청 경로 (어떻게 알고 신청했는지) */
  route: string;
  teamName: string;
  /** 신청서 파일의 Storage 경로(관리자만 읽기) — 첨부하지 않았으면 빈 문자열 */
  applicationFilePath: string;
  applicationFileName: string;
  privacyAgreed: boolean;
  status: ExternalApplicationStatus;
  note?: string;
  appliedAt: number;
  processedAt?: number;
  /** 개인정보 파기 예정 시각 (회차 진행 종료 + 1년) */
  retainUntil: number;
}

/** 관리자가 열람(서버 복호화)했을 때만 받는 외부인 개인정보 원문. 화면 메모리에만 두고 저장하지 않는다. */
export interface ExternalPrivateInfo {
  phone: string;
  email: string;
  teamMembers: string;
  answers: Record<string, ProgramAnswer>;
}

// ─── 학생 알림 ────────────────────────────────────────────────────────────────

/** 알림 분류 — 학생 알림 목록의 작은 꼬리표로 보인다. */
export const NOTIFICATION_CATEGORIES = ["공지", "프로그램", "마일리지", "중고급 이수", "정보 등록"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** 관리자가 처리할 때 자동으로 나가는 알림의 종류. 관리자 화면에서 종류별로 켜고 끈다. */
export const AUTO_NOTIFICATION_EVENTS = [
  "mileageApproved",
  "mileageRejected",
  "mileageGranted",
  "mileagePaid",
  "mileageRecalled",
  "advancedResult",
  "eligibilityResult",
  "programConfirmed",
  "programRejected",
  "programMileage",
  "programNonPayment",
] as const;
export type AutoNotificationEvent = (typeof AUTO_NOTIFICATION_EVENTS)[number];

/** notificationSettings/autoNotifications — 없는 키는 켜짐(true)으로 본다. */
export type AutoNotificationSettings = Partial<Record<AutoNotificationEvent, boolean>>;

/** notifications/{id} — 학생 한 명에게 간 알림 1건. 학생은 read/readAt만 바꿀 수 있다. */
export interface StudentNotification {
  id: string;
  studentId: string;
  title: string;
  body: string;
  /** 눌렀을 때 이동할 주소. 사이트 내부 경로("/programs/abc") 또는 https 주소, 없으면 "". */
  link: string;
  category: NotificationCategory;
  /** "manual"이면 관리자가 직접 보낸 알림, 그 외에는 자동 알림 종류 */
  source: "manual" | AutoNotificationEvent;
  /** 관리자가 여러 명에게 한 번에 보낸 경우 그 발송 기록(notificationBroadcasts) id */
  broadcastId: string | null;
  read: boolean;
  readAt: number | null;
  createdAt: number;
}

/** notificationBroadcasts/{id} — 관리자가 직접 보낸 알림의 발송 기록. */
export interface NotificationBroadcast {
  id: string;
  title: string;
  body: string;
  link: string;
  category: NotificationCategory;
  /** 받는 사람을 고른 기준을 사람이 읽을 수 있게 적은 것 (예: "계좌 미등록 학생") */
  audienceLabel: string;
  recipientCount: number;
  createdAt: number;
  createdBy: string;
}
