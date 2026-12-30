<div align="center">

<img src="public/scnu-logo.png" alt="국립순천대학교" height="56" />

# A.U.R.A 마일리지

**국립순천대학교 AI인재양성부트캠프사업단 마일리지 · 중고급 이수 관리 시스템**

스프레드시트 + Google Apps Script로 운영하던 마일리지 신청을 웹 서비스로 옮겼습니다.<br/>
학생은 신청과 결과 확인을, 사업단 담당자는 심사 · 지급 · 안내를 한곳에서 처리합니다.

[**aura.scnuai.com**](https://aura.scnuai.com)

![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-App%20Hosting-FFCA28?style=flat-square&logo=firebase&logoColor=black)
![Cloudflare](https://img.shields.io/badge/Cloudflare-WAF-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Primary](https://img.shields.io/badge/Primary-%234B47E0-4B47E0?style=flat-square)

</div>

---

## 한눈에 보기

<table>
<tr>
<td width="33%" valign="top">

**🎓 학생**

마일리지 · 프로그램 · 중고급 이수 신청<br/>
마이페이지 콘솔에서 현황과 내역 확인<br/>
이수증 내려받기, 알림함으로 소식 받기

</td>
<td width="33%" valign="top">

**🛠️ 담당자**

카테고리별 관리자 콘솔과 Ctrl+K 검색<br/>
심사 · 지급 · 회수 · 이수증 발급<br/>
화면마다 "사용법" 버튼으로 업무 안내

</td>
<td width="33%" valign="top">

**🔒 보안**

Firestore · Storage 규칙이 실제 접근 통제<br/>
관리자 클레임 + TOTP + 허용 IP · 기기 인증서<br/>
개인정보 암호화와 보안 로그 · 감사 기록

</td>
</tr>
</table>

---

## 목차

- [주요 기능](#주요-기능)
- [화면 디자인](#화면-디자인)
- [기술 스택](#기술-스택)
- [프로젝트 구조](#프로젝트-구조)
- [데이터 모델](#데이터-모델)
- [보안 모델](#보안-모델)
- [시작하기](#시작하기)
- [배포](#배포)
- [운영 스크립트](#운영-스크립트)
- [문제 해결](#문제-해결)

---

## 주요 기능

### 학생

| 기능 | 경로 | 설명 |
| --- | --- | --- |
| 홈 | `/` | 한 번 스크롤하면 다음 섹션으로 넘어가는 전체 화면 섹션. 히어로의 A · U · R · A 글자와 3D 마스코트(Volty · Coreni · Physical)는 마우스나 손가락으로 끌 수 있습니다. **A.U.R.A TABLE**에 마일리지 점수표가 나옵니다 |
| 학번 로그인 | `/login` | `{학번}@s.scnu.ac.kr` 계정입니다. 초기 비밀번호 `00000000`(0 여덟 개)으로 처음 로그인하면 비밀번호를 반드시 바꿔야 합니다. 학번 메일을 쓰지 않는 학생은 학교 메일 아이디(예: `tetelong`)로 로그인합니다. **비밀번호를 5번 연속 틀리면 계정이 잠기고**, 학교 메일로 비밀번호를 재설정하면 풀립니다 |
| 비밀번호 변경·찾기 | `/change-password` `/forgot-password` | 로그인 계정의 학교 메일로 받은 6자리 인증번호로 본인을 확인합니다 |
| 학생 등록 | `/register` | 학생명단에 없는 학생이 이름·학번·학과를 입력하고 학번 메일 인증을 마치면 바로 계정이 생성됩니다 |
| 학교 메일로 가입 신청 | `/register/email` | 학번 메일을 쓰지 않는 학생이 실제 학교 메일로 인증하고 비밀번호를 정해 신청합니다. 관리자 승인 후 그 메일 아이디로 로그인합니다 |
| 마일리지 신청 | `/apply` · `/mypage/mileage/apply` | 활동을 고르면 마일리지와 필요 증빙이 자동으로 표시되고, 증빙파일을 첨부해 신청합니다. "현재 학기"의 신청 기간에만 받습니다. 점수는 점수표와 정확히 같아야 저장됩니다 |
| 비교과 프로그램 | `/programs` `/programs/my` | 회차별로 신청하고 신청 내역을 확인합니다. 정원이 차거나 신청기간이 끝나면 신청 버튼이 사라집니다 |
| 외부인 신청 · 조회 | `/programs/external` | 로그인 없이 프로그램을 신청한 외부인이 이름 · 번호 · 조회 비밀번호로 신청을 조회하거나 취소합니다 |
| 중고급 이수요건 확인 | `/apply-advanced/eligibility-check` · `/mypage/advanced/eligibility` | 참여학과 학생이 성적증명서를 첨부해 이수 현황을 미리 점검받습니다. 비교과는 본인의 **인정된 비교과 참여 기록**(또는 신청 중인 비교과 프로그램)에서 고릅니다 |
| 중고급 이수 신청 | `/apply-advanced` · `/mypage/advanced/apply` | 장학금 트랙을 신청합니다. 신청 마감일이 지난 학기는 고를 수 없고, 비교과는 지급완료된 비교과 참여 기록에서 고릅니다 |
| 마이페이지 | `/mypage` | 학생 콘솔입니다. **홈**(현황 요약), **마일리지**, **중고급 이수**(트랙 이수 현황, 이수증 내려받기), **프로그램**, **내 계정**(휴대전화 · 계좌) 화면으로 나뉩니다. 로그아웃하면 화면에 남은 데이터를 바로 지웁니다 |
| 알림함 | `/mypage/notifications` | 새 알림은 빨간 점과 개수로 표시됩니다. 누르면 읽음 처리되고 연결된 페이지로 이동하며, "모두 읽음"도 할 수 있습니다 |
| 공지사항 | `/announcements` | 검색과 10개씩 페이지네이션이 있는 게시판입니다. 7일 이내 글에는 NEW, 첨부가 있으면 클립 아이콘이 붙습니다. 상세에는 이미지 · 본문 · 첨부파일, **누적 조회수**, 이전 글 · 다음 글이 나옵니다 |

> 참여학과는 인공지능공학전공, 전기공학전공, 전자공학전공입니다.

### 관리자 (`/admin`)

관리자 화면은 콘솔 형태입니다. 왼쪽 카테고리 레일 + 메뉴 패널(접기 가능), **Ctrl+K** 메뉴 · 학번 검색, 모바일 메뉴 시트, 상단의 처리 대기 건수와 **메인** 버튼이 있습니다. 모든 화면 제목 옆의 **사용법** 버튼으로 그 화면의 안내를 바로 볼 수 있습니다.

| 카테고리 | 메뉴 | 설명 |
| --- | --- | --- |
| 홈 | 대시보드 | 마일리지 · 중고급 이수 · 이수요건 확인 신청을 승인 · 반려 · 판정합니다. 학생이 고른 비교과가 검증된 기록이면 "비교과 인정"으로 표시하고, 학생의 비교과 지급완료 이력을 함께 보여줍니다 |
| | 처리 내역 · 사용법 안내 | 처리가 끝난 건 조회 · 상태 변경 / 전체 화면 사용법과 기기 등록 안내 PDF |
| 학생 | 학생 관리 | 마일리지 순위, 정렬 가능한 열, 학생 정보 수정 · 탈퇴. 학생 상세에서 지급완료 · 회수 · 이수 과목 체크를 처리합니다 |
| | 학생 등록 신청 · 학생 알림 · 개인정보 동의자 | 등록 승인 / 대상(전체 · 참여학과 · 학과 · 휴대전화/계좌 미등록 · 학번 직접 입력)을 골라 알림 발송, 읽음 수 확인, 자동 알림 켜기/끄기 / 동의 내역 엑셀 일괄 · 개별 등록 |
| 마일리지·지급 | 지급 관리 | 학기별 환산금액 확정과 장학금 지급(계좌 엑셀 내보내기는 감사 로그 기록). 같은 해 2학기 중고급 이수자는 마일리지 장학금 대상에서 빠지고, 아직 회수하지 않은 몰입형 마일리지를 빼고 계산하는 옵션이 있습니다 |
| | 일괄지급 · 몰입형 마일리지 회수 | 여러 학생 마일리지 일괄 지급 / 중고급 이수가 승인된 학생의 부트캠프(몰입형) 마일리지 회수 · 회수 취소 |
| | 마일리지 점수표 | 활동명 · 점수 · 증빙 · 순서 · 표시 문구를 수정하고 항목을 **숨김** 처리합니다. 저장하면 점수 색인(`mileageScoreIndex`)도 같이 갱신됩니다 |
| 프로그램 | 프로그램 관리 | 게시글(이미지 · 본문 양식 · 첨부), 회차 · 정원, 외부 신청 인원, 신청자 확정 · 반려 · 지급(학생별 점수 조정 가능). **알림으로 홍보** 버튼으로 바로 홍보 알림을 보냅니다 |
| | 비교과 참여자 | 비교과로 지정된 프로그램에서 지급완료된 학생 목록(검색 · 필터 · 정렬 · 엑셀) |
| 중고급 이수 | 트랙 · 신청 관리 / 이수자 명단 | 트랙과 등급별 교과목 / 이수자 명단(승인됐지만 장학금 미지급인 학생 포함, 지급 상태 · 트랙 필터 · 엑셀) |
| | 이수증 관리 | 이수증 발급(장학금 지급완료 시 자동 발급), 번호 관리, 한 파일(PDF) · 개별 파일(ZIP) 내려받기, 학생 본인 확인 조건과 내려받기 횟수 제한, 양식 교체 |
| 사이트 관리 | 공지사항 · 메뉴 · 퀵메뉴 · 방문자 통계 | 공지(이미지 · 첨부파일 · 공지용 본문 양식 버튼 · 누적 조회수), 헤더 메뉴, 퀵메뉴, 기간별 방문자 수 |
| 설정 | 학기 관리 | 마일리지 학기(신청 기간 · 상태 배지), 중고급 신청 학기(**신청 마감일**), 이수 학기(종강일), 몰입형 학기 |
| | 관리자 계정 · 보안 로그 (최고 관리자) | 담당자 관리자 계정 발급 · 정지 · MFA 초기화, 허용 IP(Cloudflare WAF 목록과 동기화) / 관리자 로그인 기록, 보안 이벤트, 개인정보 열람 기록, 함수별 IP 호출 제한 · IP 차단, 보안 대응 매뉴얼 |

### 자동 알림

관리자가 아래 처리를 하면 해당 학생 알림함에 자동으로 알림이 갑니다. 종류별 켜기/끄기는 **학생 알림 → 자동 알림 설정**에서 합니다.

| 분류 | 알림 |
| --- | --- |
| 마일리지 | 신청 승인 · 반려, 관리자 직접 · 일괄 지급, 장학금 지급완료, 회수 |
| 중고급 이수 | 이수 신청 승인 · 반려, 이수요건 확인 결과(충족 · 미충족) |
| 프로그램 | 참여 확정, 신청 반려, 마일리지 지급, 마일리지 미지급 |

---

## 화면 디자인

학교 사업단 사이트에 맞게 **화려함보다 읽기 쉬운 단순한 카드형 레이아웃**을 기본으로 합니다.

- **레이아웃**: 연한 회색 배경 위에 흰 카드(`rounded-2xl`, 얇은 테두리)를 올려 그림자 없이도 영역이 구분됩니다. 홈은 화면 단위로 스냅되는 섹션(`01 ABOUT`, `02 HOW TO` …)이고, 섹션마다 흰색 · 연한 남색 · 짙은 남색 배경이 번갈아 나옵니다.
- **헤더**: 가운데 알약형 메뉴(현재 메뉴만 흰 알약), 마우스를 올리면 하위 메뉴가 펼쳐지는 패널. 768px 미만에서는 ☰ 메뉴로 바뀌고 푸터 메뉴는 숨깁니다. 마이페이지도 같은 헤더를 씁니다.
- **콘솔**: 관리자 화면과 마이페이지는 왼쪽 메뉴 + 본문 구조의 콘솔(`src/components/console`)을 함께 씁니다.
- **로딩**: "불러오는 중" 글자 대신 **스켈레톤 UI**(`src/components/ui/Skeleton.tsx`)로 글 · 이미지 · 표가 들어올 자리를 먼저 보여줍니다. 움직임 줄이기 설정에서는 깜빡이지 않고, 화면 낭독기에는 "불러오는 중"으로 읽힙니다.
- **상태 표시**: 승인 · 충족은 초록, 검토중은 주황, 반려 · 미충족은 빨강 배지로 통일하고, 처리 대기 건수는 숫자 배지로 보여줍니다.
- **글자**: Geist + 시스템 한글 폰트. 한글은 단어 중간에서 줄바꿈하지 않습니다(`break-keep`).

| 토큰 | 값 | 쓰임 |
| --- | --- | --- |
| `primary` | ![#4b47e0](https://img.shields.io/badge/-%234b47e0-4b47e0?style=flat-square) | 주요 버튼, 선택된 탭, 강조 숫자 |
| `primary-light` | ![#eef0fe](https://img.shields.io/badge/-%23eef0fe-eef0fe?style=flat-square) | 선택 항목 배경, 배지 |
| `background` | ![#f5f7fb](https://img.shields.io/badge/-%23f5f7fb-f5f7fb?style=flat-square) | 페이지 배경 |
| `foreground` | ![#1b2033](https://img.shields.io/badge/-%231b2033-1b2033?style=flat-square) | 본문 글자 |
| `muted` | ![#6b7286](https://img.shields.io/badge/-%236b7286-6b7286?style=flat-square) | 보조 글자 |
| `success` / `warning` / `danger` | ![#16a34a](https://img.shields.io/badge/-%2316a34a-16a34a?style=flat-square) ![#d97706](https://img.shields.io/badge/-%23d97706-d97706?style=flat-square) ![#dc2626](https://img.shields.io/badge/-%23dc2626-dc2626?style=flat-square) | 상태 배지 |

색은 `src/app/globals.css`의 `@theme inline` 토큰으로만 쓰고, 화면 코드에 색상값을 직접 적지 않습니다.

---

## 기술 스택

| 영역 | 사용 기술 |
| --- | --- |
| 프론트엔드 | [Next.js](https://nextjs.org) 16.5 (App Router), React 19, TypeScript, Tailwind CSS v4, lucide-react, react-hook-form + zod |
| 백엔드 | [Firebase](https://firebase.google.com): Authentication(Identity Platform, TOTP MFA, 차단 함수), Firestore, Storage, Cloud Functions (2nd Gen, `asia-northeast3`, Node 24) |
| 봇 방지 | App Check(reCAPTCHA Enterprise), reCAPTCHA v3 (둘 다 모니터 모드) |
| 호스팅 | Firebase App Hosting (`main` 브랜치 자동 배포), Cloudflare DNS · WAF · 기기 인증서(mTLS) |
| 메일 | [Resend](https://resend.com): 인증번호, 계좌 변경 · 관리자 로그인 알림 |
| 문서 | [SheetJS](https://sheetjs.com) 0.20.3 (공식 CDN 배포본) 엑셀, pdf-lib · fflate(이수증 PDF 나누기 · ZIP), qrcode(TOTP 등록 QR) |

---

## 프로젝트 구조

```text
aura/
├─ src/
│  ├─ app/              # 화면(App Router). /admin 관리자 콘솔, /mypage 학생 콘솔
│  ├─ components/       # 공용 UI(Card·Button·Badge·Skeleton), 콘솔, 인증, 관리자, 마이페이지 컴포넌트
│  ├─ lib/              # Firebase 클라이언트, Firestore 접근 함수, 인증 훅, 자동 알림, 관리자 메뉴 · 사용법
│  ├─ proxy.ts          # *.hosted.app · *.run.app에서 /admin 숨김, Cloudflare Access JWT 검증
│  └─ types/models.ts   # Firestore 문서 타입(컬렉션별 설명 주석 포함)
├─ functions/src/       # Cloud Functions (계정 · 로그인 잠금, 암호화, 신청, 이수증, 보안 로그, 호출 제한)
├─ scripts/             # 시딩·마이그레이션·운영 스크립트 (gcloud ADC로 실행)
│  └─ admin-lock/       # 관리자 잠금(클레임 · TOTP · 허용 IP · Cloudflare) 스크립트와 런북
├─ docs/admin-guides/   # 기기 등록 안내 문서(→ public/admin/guides/*.pdf)
├─ firestore.rules      # Firestore 보안 규칙 ← 실제 접근 통제
├─ storage.rules        # Storage 보안 규칙
├─ apphosting.yaml      # App Hosting 환경 변수(공개 값만)
└─ next.config.ts       # 보안 헤더(CSP 등)
```

---

## 데이터 모델

`AURA 마일리지 DB.xlsx`의 시트를 Firestore 컬렉션으로 옮긴 것에서 시작했습니다. `전체현황` 시트는 저장하지 않고 조회할 때 `mileageApplications`에서 계산합니다. 문서 구조는 `src/types/models.ts`에 주석과 함께 정리되어 있습니다.

<details>
<summary><b>컬렉션 목록 펼치기</b></summary>

#### 학생·계정

| 컬렉션 | 용도 |
| --- | --- |
| `students` | 학생명단(학번·이름·학과·비밀번호 강제변경 여부·`authUid`) |
| `admins` | 관리자 UID(문서 + admin 클레임 + TOTP 로그인이 모두 있어야 관리자) |
| `studentRegistrationRequests` / `studentRegistrationLogs` / `registrationVerifications` | 학생 등록 신청 대기열 / 등록 시도 기록 / 등록 메일 인증 |
| `emailAccountRequests` / `emailAccountVerifications` | 학교 메일 가입 신청 / 메일 인증 |
| `privacyConsents` | 개인정보 이용 동의 내역 |
| `passwordResets` / `passwordResetRequests` | 비밀번호 인증번호(Cloud Functions 전용) |
| `loginGuards` | 학생 로그인 연속 실패 횟수와 잠금(Cloud Functions 전용) |

#### 마일리지·중고급

| 컬렉션 | 용도 |
| --- | --- |
| `activityStandards` | 마일리지 활동기준(구분·활동명·점수·필요증빙·숨김) |
| `mileageScoreIndex` | `구분|활동명` → 점수 색인(`current`). 규칙이 학생 신청 점수를 이것과 대조합니다. 숨긴 항목은 빠집니다 |
| `mileageApplications` | 마일리지 신청(관리자 일괄부여·프로그램 지급 포함, 지급 점수 `mileageGrantedAmount`) |
| `advancedApplications` | 중고급 이수 신청 |
| `eligibilityChecks` | 중고급 이수요건 확인(항목별 판정) |
| `advancedRecipients` | 중고급 이수자 명단 |
| `advancedTracks` | 트랙과 등급별 이수 교과목, 신청 가능 학과 |
| `trackCompletions` / `trackCompletionAcks` | 학생별 트랙 이수 과목 체크 / 학생이 마지막으로 확인한 버전 |
| `subjectMaster` / `immersiveSubjects` | 이수과목 마스터 / 몰입형 교과목 |
| `semesters` / `semesterState` | 학기 목록 / 현재 학기(`current`), 중고급 신청 학기별 마감 시각(`advancedTargetDeadlines`) |
| `completionSemesters` / `immersiveSemesters` / `advancedTargetSemesters` | 이수 학기(종강일) / 몰입형 학기 / 중고급 신청 학기(신청 마감일 `applyEnd`) |

#### 비교과 프로그램

| 컬렉션 | 용도 |
| --- | --- |
| `programs` | 프로그램 게시글(회차, 정원, 외부 신청 인원, 신청 설문, 비교과 여부) |
| `programApplications` | 회차별 신청. 문서 ID `{programId}_{sessionId}_{studentId}`로 중복 신청을 막습니다. `submitProgramApplication` Cloud Function만 만들고, 연락처·이메일·팀원·설문 응답은 `privateEnc`(암호문)에만 둡니다 |
| `counters` | 회차별 신청 인원 카운터(정원 검사용). 재학생·외부인 신청이 함께 씁니다 |
| `externalProgramApplications` | 외부인(비로그인) 신청. 연락처·이메일·팀원·추가 질문 응답은 암호문(`privateEnc`)과 마스킹 값만 저장. 관리자만 읽기, 생성은 Cloud Function만 |
| `externalApplicantSecrets` | 외부인 조회 비밀번호(4자리)의 salt + scrypt 해시. 아무도 읽을 수 없음 |
| `externalLookupGuards` | 외부인 조회 비밀번호 오류 횟수·잠금(1시간 5회). Cloud Function만 |
| `externalApplicantAccessLogs` / `programApplicantAccessLogs` | 관리자의 외부인 / 재학생 신청자 개인정보 열람·내려받기 기록 |

#### 이수증

| 컬렉션 | 용도 |
| --- | --- |
| `certificates` | 발급된 이수증(번호 `YYYY-AIBC-0001`, 3월~다음 해 2월을 한 해로 셉니다) |
| `certificateCounters` | 사업 연도별 번호 카운터 |
| `certificateSettings` | 학생 본인 확인 조건, 기간별 내려받기 횟수 제한 |
| `certificateDownloads` / `certificateEmailCodes` / `certificateVerifyGuards` | 내려받기 기록 / 메일 인증번호 / 본인 확인 실패 잠금 |
| `certificateSecrets` / `certificateSourceKeys` | 본인 확인용 값(생년월일 등)과 원본 키. Cloud Functions 전용 |

이수증 양식(직인 이미지)은 저장소에 커밋하지 않고 Storage `certificateAssets/`에만 둡니다. 규칙에 경로가 없어 클라이언트는 읽을 수 없고, Cloud Functions만 읽어 PDF를 만듭니다.

#### 장학금·개인정보

| 컬렉션 | 용도 |
| --- | --- |
| `conversionSettings` | 마일리지 → 금액 환산 설정 |
| `scholarshipPayments` | 장학금 지급 기록 |
| `bankAccounts` | 계좌(계좌번호는 암호문, 화면에는 마지막 4자리만) |
| `studentContacts` | 휴대전화번호(암호문 + 마스킹 값) |
| `bankAccountExportLogs` / `studentInfoExportLogs` | 개인정보 내보내기 감사 로그 |

#### 사이트·운영

| 컬렉션 | 용도 |
| --- | --- |
| `announcements` | 공지사항(본문, 이미지 · 첨부파일 목록, 누적 조회수 `viewCount`). 파일은 Storage `announcements/{id}/` |
| `quickLinks` / `navMenuGroups` | 퀵메뉴 / 헤더 메뉴 |
| `notifications` | 학생 알림 1건(제목 · 내용 · 링크 · 분류 · 읽음 여부). 관리자만 만들고, 학생은 본인 것만 읽고 읽음 표시만 바꿀 수 있습니다 |
| `notificationBroadcasts` | 관리자가 직접 보낸 알림의 발송 기록(대상 · 인원). 관리자 전용 |
| `notificationSettings` | 자동 알림 종류별 켜기/끄기(`autoNotifications`), 이수 과목 알림 버전 |
| `visitStats` | 일자별 방문자 수 |
| `rateLimits` | IP별 호출 횟수 제한(Cloud Functions 전용, IP는 해시로만 저장) |

#### 보안

| 컬렉션 | 용도 |
| --- | --- |
| `securityConfig` | 관리자 허용 IP와 IP 검사 방식(`adminAccess`), 함수별 호출 제한 · 차단 IP |
| `adminSignInLogs` | 관리자 로그인 시도 기록(IP · 기기) |
| `securityEvents` | 호출 제한 초과, App Check · reCAPTCHA 실패, 잠금, 관리자 함수 무단 호출 같은 이벤트. 종류 · 함수 · 출처 · 시간별로 묶어 세고, IP는 마스킹, 90일 뒤 만료 |

</details>

---

## 보안 모델

> [!IMPORTANT]
> **실제 접근 통제는 `firestore.rules`와 `storage.rules`가 담당합니다.** 화면의 로그인 처리나 조건부 렌더링은 사용 편의를 위한 것일 뿐입니다. 규칙을 고칠 때는 항상 "로그인 없이, 혹은 다른 학생 계정으로 이 요청을 직접 보내면 무엇이 보이는가"를 기준으로 검토하세요.

### 한눈에 보기

| 영역 | 적용 내용 |
| --- | --- |
| 데이터 접근 | 학생 정보와 신청서는 본인(`isActiveSelf`)과 관리자(`isAdmin`)만 읽을 수 있습니다. `students` 문서는 초기 비밀번호 상태에서는 본인도 읽을 수 없고, 그 단계 화면은 `getMyAccountStatus` 함수로 상태만 받습니다 |
| 관리자 권한 | `isAdmin()`(규칙)과 `requireAdminAuth`(함수)는 **admin 커스텀 클레임 + TOTP 2단계 로그인 + 로그인 12시간 이내 + `admins/{uid}` 문서**를 모두 요구합니다. 관리자 로그인은 `beforeAdminSignIn` 차단 함수가 허용 IP를 검사합니다(`alert`: 허용 IP 밖 로그인 시 알림 메일, `block`: 차단). 자세한 절차는 [`scripts/admin-lock/README.md`](scripts/admin-lock/README.md) |
| 관리자 화면 노출 | Cloudflare WAF가 `/admin*`을 **허용 IP 또는 유효한 기기 인증서(mTLS)**에만 열고, `src/proxy.ts`는 `*.hosted.app` · `*.run.app` 주소에서 `/admin`을 숨깁니다. 이 둘은 보조 수단이고 실제 보호는 위 서버측 조건입니다 |
| 학생 로그인 | `studentSignIn` 함수가 비밀번호를 확인하고 연속 실패를 셉니다. 5회 실패하면 잠기고(`loginGuards`), 로그인 차단 함수(`beforeAdminSignIn`)도 잠긴 계정을 거부합니다. 학교 메일로 비밀번호를 재설정하면 풀립니다 |
| 초기 비밀번호 계정 | `mustChangePassword: true`인 계정은 규칙(`isActiveSelf`)과 함수(`requireActiveStudent`) 양쪽에서 본인 데이터 읽기, 신청, 업로드, 계좌·전화번호 등록이 막힙니다 |
| 학번 메일이 아닌 계정 | 학번은 Auth 커스텀 클레임 `studentId`로 판단합니다(Admin SDK만 쓸 수 있음). 가입 신청 계정은 메일 인증 후 사용 중지 상태로 만들어지고, 관리자 승인(`approveEmailAccountRequest`) 때 클레임을 심고 활성화합니다 |
| 계정 묶기·세션 | `students.authUid`에 기록된 Auth 계정만 본인으로 인정합니다. 비밀번호를 바꾸면 모든 세션을 끊고(`revokeRefreshTokens`), `passwordChangedAt`(초) 이전에 로그인한 토큰(`auth_time`)은 규칙·함수에서 거부합니다 |
| 신청서 검증 | 이름·학과가 학생명단과 같아야 하고, 첨부 파일은 본인 Storage 경로만 받습니다. 허용된 필드만 쓸 수 있습니다(`keys().hasOnly`). 마일리지 점수는 `mileageScoreIndex/current`와 정확히 같아야 하고, 중고급 신청의 비교과 선택은 본인의 지급완료 비교과 기록인지 규칙이 확인합니다 |
| 파일 | 크기 제한과 함께 HTML·SVG·XML·스크립트 형식을 차단합니다. 증빙 · 성적증명서 · 신청 첨부는 로그인한 사용자의 Storage 권한으로 내려받고(`StorageFileLink`), `revokeFileDownloadTokens`가 매시간 비공개 업로드의 공개 다운로드 토큰을 지워 새어 나간 링크가 1시간 뒤 막힙니다 |
| 인증 | 비밀번호 8~64자 정책, 클라이언트 회원가입 차단. 학생 등록(`registerStudent`)은 학교 메일 인증번호를 확인한 뒤에만 계정을 만들고, 학생이 직접 비밀번호를 정합니다 |
| 인증번호 | 안전한 난수로 만들고 해시로 저장합니다. 10분 유효, 5회 시도, 60초 재발송 간격, 시간당 5회. 비밀번호 찾기·학생 등록은 학번 등록 여부와 상관없이 같은 응답을 줍니다 |
| 남용 방지 | 로그인 없이 부르는 함수에 IP별 호출 제한을 둡니다(최고 관리자가 함수 묶음별로 조정 · IP 차단). App Check와 reCAPTCHA v3(액션 일치 · 점수 0.5 이상)는 현재 **모니터 모드**(`APP_CHECK_MODE`, `RECAPTCHA_MODE`)라 실패를 보안 로그에만 남깁니다. 방문 통계 · 조회수는 클라이언트가 직접 쓸 수 없습니다 |
| 학생 알림 | `notifications`는 관리자만 생성 · 삭제하고(필드 · 길이 검증), 학생은 본인 알림의 `read` · `readAt`만 바꿀 수 있습니다. 링크는 사이트 내부 경로나 `https://` 주소만 허용합니다 |
| 신청 기간 | 마일리지는 `semesterState/current`의 신청 기간, 중고급 이수 신청 · 이수요건 확인은 `semesterState/advancedTargetDeadlines`의 학기별 마감 시각을 규칙에서 검사합니다 |
| 보안 로그 | 최고 관리자 전용 `/admin/security`에서 관리자 로그인(IP · 기기), 보안 이벤트, 개인정보 열람 · 관리자 계정 변경을 1/7/30/90일 단위로 봅니다. 기록 실패는 원래 요청을 막지 않습니다 |
| 보안 헤더 | CSP(`script-src-attr 'none'`, `object-src 'none'`, `frame-ancestors 'none'`, 실제 쓰는 호스트로 제한한 `connect-src` · `img-src` 등), HSTS, COOP, `X-Frame-Options`, `nosniff`. `'unsafe-inline'`은 빼면 하이드레이션이 깨져서 남겨 두었습니다 |

### 개인정보 암호화

- **계좌번호**: `saveBankAccount` 함수가 암호화한 값(`accountNumberEnc`)과 마지막 4자리만 저장하고, 저장할 때마다 학교 메일로 알림을 보냅니다. `bankAccounts`는 클라이언트가 직접 쓸 수 없습니다. 복호화는 관리자가 지급 관리에서 엑셀을 내보낼 때 `exportBankAccountsForPayment` 안에서만 일어나고, 그때마다 `bankAccountExportLogs`에 기록이 남습니다.
- **휴대전화번호**: `savePhoneNumber` 함수가 `studentContacts`에 암호문(`phoneEnc`)과 마스킹 값(`010-****-1234`)만 저장합니다.
- **재학생 프로그램 신청자**: `submitProgramApplication`이 신청기간·정원·중복·첨부 경로를 서버에서 확인하고, 연락처·이메일·팀원·설문 응답을 `PHONE_ENC_KEY`로 암호화(AES-256-GCM, 문서 ID를 AAD로)해 저장합니다. 관리자는 `revealProgramApplicants`로 열람·내려받기 때만 원문을 받고 `programApplicantAccessLogs`에 기록이 남습니다. 예전 평문 신청은 `secureLegacyProgramApplications`(매일 04:30)가 옮깁니다.
- **외부인 신청자**: `submitExternalApplication`이 연락처·이메일·팀원·추가 질문 응답을 `EXTERNAL_PII_ENC_KEY`로 암호화하고, 문서에는 마스킹 값만 평문으로 둡니다. 관리자 열람은 `revealExternalApplicants`로만 하고 `externalApplicantAccessLogs`에 남습니다. 본인 조회·취소는 이름+번호의 HMAC 검색키와 조회 비밀번호(scrypt)로 확인하고, 회차 종료 1년 뒤 `purgeExpiredExternalApplications`가 자동 파기합니다.
- **키 관리**: `RESEND_API_KEY`, `BANK_ACCOUNT_ENC_KEY`, `PHONE_ENC_KEY`, `EXTERNAL_PII_ENC_KEY`, `RECAPTCHA_SECRET_KEY`, `CF_LIST_TOKEN`(허용 IP → Cloudflare 목록 동기화)은 코드가 아니라 Cloud Functions 시크릿(Secret Manager)에 있습니다.

### 주의 사항

> [!WARNING]
> - **초기 비밀번호를 8자 미만으로 바꾸지 마세요.** Firebase Auth 비밀번호 정책은 관리자 SDK의 계정 생성에도 적용되어, 학생 등록이 실패합니다.
> - **클라이언트 회원가입을 다시 켜지 마세요.** 켜면 누구나 다른 학생의 학번으로 가입할 수 있습니다.
> - **학생 계정을 만드는 새 경로를 추가하면 `students.authUid`도 함께 기록하세요.** 빠지면 `npm run backfill-student-auth-uid -- --apply`로 채웁니다.
> - **학번 메일이 아닌 계정에는 반드시 `studentId` 커스텀 클레임과 `students.loginEmail`을 함께 기록하세요.** 클레임이 없으면 규칙이 그 계정을 본인으로 인정하지 않습니다.
> - **암호화 키(`PHONE_ENC_KEY`, `EXTERNAL_PII_ENC_KEY`, `BANK_ACCOUNT_ENC_KEY`)를 함부로 다시 만들지 마세요.** 이전 키로 저장한 값은 새 키로 풀 수 없습니다. 바꿀 때는 `scripts/migrate-phone-encryption-key.mjs`처럼 재암호화 스크립트를 먼저 실행해야 합니다.
> - **점수표를 스크립트로 바꿨다면 `scripts/build-mileage-score-index.mjs`를 다시 실행하세요.** 관리자 화면에서 저장하면 색인이 함께 갱신됩니다.
> - **이 저장소는 공개 저장소입니다.** 이수증 양식, `serviceAccountKey.json`, `.env*`(단, 비밀이 아닌 `functions/.env`는 예외)는 커밋하지 마세요.
> - 외부 스크립트나 새 API 호스트를 추가하려면 `next.config.ts`의 CSP(`script-src`, `connect-src`, `img-src`)에 그 호스트를 넣어야 합니다.
> - **Cloudflare에서 HTTP/3(QUIC)을 켜지 마세요.** 크롬이 HTTP/3로 접속하면 클라이언트 인증서를 보내지 않아 기기 인증서로 들어오는 관리자가 막힙니다. 카카오톡 같은 앱 내 브라우저도 인증서를 쓰지 못합니다.

---

## 시작하기

### 요구 사항

- Node.js 24 이상
- Firebase CLI (`npx firebase` 사용 가능)
- `aura-d2e32` Firebase 프로젝트 접근 권한, gcloud CLI(스크립트 실행용)

### 1. 환경 변수

`.env.local.example`을 복사해 `.env.local`을 만들고, Firebase 콘솔 > 프로젝트 설정 > 일반 > 내 앱(웹)의 SDK 구성 값을 채웁니다. 배포 환경의 공개 값(Firebase 설정, reCAPTCHA 사이트 키)은 `apphosting.yaml`에 있습니다.

### 2. 로컬 실행

```bash
npm install
npm run dev
```

[http://localhost:3000](http://localhost:3000)에서 확인할 수 있습니다.

### 3. 스크립트 인증

서비스 계정 키 파일 대신 운영자 본인의 gcloud 로그인(ADC)을 씁니다.

```bash
gcloud auth application-default login
```

`scripts/_firebaseAdmin.mjs`는 `serviceAccountKey.json`이 있으면 그것을, 없으면 ADC를 씁니다.

### 4. 데이터 시딩

```bash
npm run seed
```

`.env.local`의 `EXCEL_DB_PATH`가 가리키는 엑셀 파일을 Firestore에 반영합니다. 학번·신청ID 같은 원본 키를 문서 ID로 써서 여러 번 실행해도 안전합니다. 그다음 `node scripts/build-mileage-score-index.mjs`로 점수 색인을 만듭니다.

### 5. 관리자 지정

관리자는 클레임 · TOTP · 허용 IP가 모두 필요합니다. 처음 적용 순서와 관리자 추가 · 회수 방법은 [`scripts/admin-lock/README.md`](scripts/admin-lock/README.md)를 따르세요. 이후 담당자 계정은 최고 관리자가 **관리자 계정** 화면에서 발급합니다.

### 6. 학생 계정 일괄 생성

```bash
npm run create-student-accounts
```

`students`의 모든 학생에게 `{학번}@s.scnu.ac.kr` / `00000000` 계정을 만들고 `mustChangePassword: true`로 표시합니다. 이미 계정이 있으면 건너뜁니다.

---

## 배포

| 대상 | 방법 |
| --- | --- |
| Next.js 웹 앱 | `main`에 푸시하면 App Hosting 백엔드(`aura`)가 자동으로 빌드·배포합니다 |
| Firestore·Storage 규칙 | 아래 명령을 직접 실행합니다 (**푸시만으로는 반영되지 않습니다**) |
| Cloud Functions | 아래 명령을 직접 실행합니다 (**푸시만으로는 반영되지 않습니다**) |
| 도메인 | Cloudflare DNS에 App Hosting이 안내하는 레코드로 `aura.scnuai.com`을 연결합니다 |

> [!TIP]
> 규칙이나 함수가 바뀌는 변경은 **규칙 · 함수를 먼저 배포한 뒤** `main`에 푸시하세요. 새 화면이 옛 규칙에 막히는 일을 막습니다.

### 규칙 배포

```bash
NODE_OPTIONS=--dns-result-order=ipv4first npx firebase deploy --only firestore:rules,firestore:indexes,storage
```

> [!NOTE]
> Storage는 `storage:rules` 형식을 지원하지 않습니다. 콜론 뒤를 멀티 버킷 타겟 이름으로 해석해 실패하므로 `storage`만 지정하세요.

### Cloud Functions 배포

시크릿은 최초 1회만 등록합니다.

```bash
npx firebase functions:secrets:set RESEND_API_KEY
npx firebase functions:secrets:set RECAPTCHA_SECRET_KEY
npx firebase functions:secrets:set CF_LIST_TOKEN

# 계좌번호 · 전화번호 · 외부인 개인정보 암호화 키 (서로 다른 키로 각각 생성)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" \
  | npx firebase functions:secrets:set BANK_ACCOUNT_ENC_KEY --data-file -
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" \
  | npx firebase functions:secrets:set PHONE_ENC_KEY --data-file -
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" \
  | npx firebase functions:secrets:set EXTERNAL_PII_ENC_KEY --data-file -

NODE_OPTIONS=--dns-result-order=ipv4first FIREBASE_FUNCTIONS_DISCOVERY_OUTPUT_PATH=true \
  npx firebase deploy --only functions
```

특정 함수만 배포할 때는 `--only functions:recordView,functions:getRateLimitConfig`처럼 지정합니다. `functions/.env`의 `APP_CHECK_MODE`, `RECAPTCHA_MODE`(`off` · `monitor` · `enforce`)로 봇 방지 강도를 정합니다.

---

## 운영 스크립트

`scripts/` 안의 스크립트는 gcloud ADC 로그인으로 실행합니다. 각 파일 상단 주석에 용도와 사용법이 있습니다. 데이터를 바꾸는 일회성 스크립트는 기본이 **미리보기(dry-run)**이고 `--apply`를 붙여야 실제로 반영됩니다.

| 명령 / 파일 | 용도 |
| --- | --- |
| `npm run seed` | 엑셀 DB를 Firestore에 반영 |
| `npm run create-student-accounts` | 학생 계정 일괄 생성 |
| `npm run backfill-student-auth-uid` | 학생 문서에 Auth 계정 uid(`authUid`) 기록 (`-- --apply`로 반영) |
| `npm run set-student-login-email -- <학번> <메일>` | 학번 메일을 쓰지 않는 학생의 로그인 아이디를 학교 메일로 바꾸고 초기 비밀번호로 되돌림 (`--apply`로 반영) |
| `npm run seed-advanced-tracks` / `seed-immersive-subjects` / `seed-nav-menus` | 중고급 트랙·교과목 / 몰입형 교과목 / 헤더 메뉴 시딩 |
| `npm run sort-completion-semesters` | 이수 학기 정렬 |
| `npm run migrate-advanced-semesters` / `migrate-advanced-target-semester` | 중고급 학기 데이터 마이그레이션 |
| `scripts/build-mileage-score-index.mjs` | 활동기준에서 점수 색인(`mileageScoreIndex/current`)을 다시 만듦 |
| `scripts/upload-certificate-template.mjs <이미지>` | 이수증 양식을 Storage에 올림(관리자 화면 "양식 교체"와 같음) |
| `scripts/import-issued-certificates.mjs` | 시스템 밖에서 먼저 발급한 이수증을 등록하고 번호 카운터를 맞춤 |
| `scripts/delete-pending-advanced-for-paid.mjs` | 이미 중고급 장학금을 받은 학생의 검토중 신청 정리 |
| `scripts/import-privacy-consents.mjs` | 개인정보 동의 내역 일괄 등록 |
| `scripts/backfill-*.mjs` | 누락 필드 채우기(학생 uid, 이수 학기 종강일, 트랙 신청 가능 학과) |
| `scripts/reset-initial-passwords.mjs` | 초기 비밀번호 미변경 계정을 현재 초기 비밀번호로 맞추기 |
| `scripts/migrate-phone-encryption-key.mjs` | 전화번호를 전용 키로 재암호화하고 평문 번호를 정리 |
| `scripts/admin-lock/*` | 관리자 클레임, TOTP 사용 설정, 허용 IP, 관리자 비밀번호 교체, Cloudflare WAF · Access · 기기 인증서 (자세한 내용은 해당 폴더 README) |

---

## 문제 해결

<details>
<summary><b>Windows에서 배포가 <code>TypeError: fetch failed</code>로 실패할 때</b></summary>

Node의 IPv6/IPv4 루프백 주소 해석 문제로 알려진 firebase-tools 이슈입니다. IPv4를 우선하도록 지정하고 다시 실행하세요.

```bash
NODE_OPTIONS=--dns-result-order=ipv4first npx firebase deploy --only functions
```

</details>

<details>
<summary><b>함수 배포가 소스 분석 단계에서 "unexpected error"로 실패할 때</b></summary>

함수 소스를 분석하는 로컬 서버에 스스로 접속하지 못해서 생깁니다. `FIREBASE_FUNCTIONS_DISCOVERY_OUTPUT_PATH=true`(필요하면 `FUNCTIONS_DISCOVERY_TIMEOUT=60`도)를 붙여 다시 배포하세요.

</details>

<details>
<summary><b>관리자도 Storage 업로드가 403으로 실패할 때</b></summary>

Storage 규칙이 Firestore(`admins` 문서 등)를 조회할 권한이 없는 상태입니다. Firebase 콘솔 > Storage > 규칙 화면에 뜨는 **문제 해결** 안내로 Storage가 Firestore에 접근할 권한을 부여하세요.

</details>

<details>
<summary><b>학생이 로그인은 되는데 아무 메뉴도 쓸 수 없을 때</b></summary>

아직 초기 비밀번호를 쓰는 계정(`mustChangePassword: true`)입니다. 보안상 비밀번호를 바꾸기 전에는 모든 기능이 막힙니다. `/change-password`에서 학교 메일 인증 후 비밀번호를 바꾸도록 안내하세요.

</details>

<details>
<summary><b>학생이 "계정이 잠겼다"고 할 때</b></summary>

비밀번호를 5번 연속 틀린 계정입니다. `/forgot-password`에서 학교 메일 인증으로 비밀번호를 재설정하면 잠금이 풀립니다.

</details>

<details>
<summary><b>학생 등록 승인이 실패할 때</b></summary>

초기 비밀번호가 Firebase Auth 비밀번호 정책(8~64자)에 맞는지 확인하세요. `functions/src/index.ts`의 `INITIAL_PASSWORD`, `src/components/auth/PasswordUi.tsx`, `scripts/create-student-accounts.mjs`가 같은 값을 써야 합니다.

</details>

---

<div align="center">
<sub>국립순천대학교 AI인재양성부트캠프사업단 · A.U.R.A · 문의 061-750-5390</sub>
</div>
