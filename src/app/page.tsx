import Link from "next/link";
import {
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  Plus,
  Rocket,
  ShieldCheck,
  Target,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { HomeHeroWords } from "@/components/home/HomeHeroWords";
import { HomeSectionPager } from "@/components/home/HomeSectionPager";
import { MILEAGE_SCORE_TABLE } from "@/lib/constants/mileageScoreTable";
import { cn } from "@/lib/utils/cn";

const AURA_LETTERS = [
  { word: "AI", title: "AI 기반 학습", desc: "AI 교육에 참여하며 디지털 역량의 기초를 다집니다.", Icon: BrainCircuit },
  { word: "Upgrade", title: "역량 향상", desc: "자격증과 심화 학습으로 전문성을 한 단계 높입니다.", Icon: TrendingUp },
  { word: "Realize", title: "실전 적용", desc: "현장실습·산학협력 프로젝트로 배운 것을 실무에 적용합니다.", Icon: Rocket },
  { word: "Achieve", title: "성과 달성", desc: "경진대회·논문 등 눈에 보이는 성과로 성장을 완성합니다.", Icon: Target },
];

const USAGE_STEPS = [
  {
    href: "/mypage",
    title: "마이페이지에서 현황 확인",
    desc: "누적 승인 마일리지, 신청 내역, 중고급 이수 진행 상황을 한눈에 볼 수 있습니다.",
    Icon: LayoutDashboard,
  },
  {
    href: "/apply",
    title: "마일리지 신청",
    desc: "활동을 고르면 받을 점수와 필요한 증빙서류가 자동으로 표시됩니다. 증빙을 첨부해 제출하세요.",
    Icon: ClipboardList,
  },
  {
    href: "/apply-advanced",
    title: "중고급 이수 신청",
    desc: "참여학과(인공지능공학·전기공학·전자공학전공) 학생을 위한 별도 장학금 트랙입니다.",
    Icon: GraduationCap,
  },
];

const NOTICES: { title: string; body: React.ReactNode }[] = [
  {
    title: "증빙서류에 학번·이름 기재",
    body: "증빙서류(파일 또는 사진)에는 반드시 본인의 학번과 이름을 기재해서 첨부해야 합니다. 기재되지 않으면 반려될 수 있습니다.",
  },
  {
    title: "환산 금액은 학기 말 확정",
    body: (
      <>
        1점당 환산 금액은 학기 말에 사업단이 예산과 인원수를 반영해 단 1회 최종 확정합니다. 확정
        전까지는 &quot;사업단 확정 대기&quot;로만 표시되며, 예상 금액을 미리 알 수 없습니다.
      </>
    ),
  },
  {
    title: "학기별 지급 한도",
    body: "확정 후 참여학과(인공지능공학전공·전기공학전공·전자공학전공)는 학기별 150만원, 비참여학과는 100만원 한도 내에서 지급됩니다.",
  },
  {
    title: "사업단 검토 후 확정",
    body: "신청 후 사업단 검토를 거쳐 승인·반려 상태로 확정되며, 허위 증빙 제출 시 마일리지가 취소될 수 있습니다.",
  },
  {
    title: "중고급 이수자 장학금과 중복 수혜 불가",
    body: "중고급 이수자 장학금을 받는 학기에는 같은 학기 A.U.R.A 마일리지 장학금이 지급되지 않습니다.",
  },
];

const ADVANCED_REQUIREMENTS = [
  {
    count: "2개",
    label: "지원 대상 교과 이수",
    hint: "초급 공통교과 제외, 본인 학과 지정 교과목 중에서 선택",
  },
  { count: "1개", label: "몰입형 교육프로그램 이수" },
  { count: "1개", label: "비교과 프로그램 이수" },
];

/** 첫 화면 요약 — 아래 안내(학기별 지급 한도·중고급 이수 장학금)와 같은 금액. */
const HERO_STATS = [
  { value: "150만원", label: ["참여학과", "학기별 최대"] },
  { value: "100만원", label: ["비참여학과", "학기별 최대"] },
  { value: "150만원", label: ["중고급 이수", "별도 장학금"] },
];

/**
 * 한 화면씩 넘기는 섹션 — 아래 각 <section>의 id와 맞춘다. dark는 배경이 진한 섹션(점 표시·스크롤 안내를 흰색으로).
 * 섹션마다 배경을 번갈아 바꿔 넘길 때 화면이 바뀌는 느낌이 들게 한다.
 */
const HOME_PAGES = [
  { id: "home-top", label: "HOME" },
  { id: "home-about", label: "ABOUT" },
  { id: "home-howto", label: "HOW TO" },
  { id: "home-advanced", label: "ADVANCED TRACK", dark: true },
  { id: "home-notice", label: "NOTICE" },
  { id: "home-table", label: "A.U.R.A TABLE" },
];

/** 섹션 위쪽 작은 번호 라벨. */
function Eyebrow({ no, label, dark }: { no: string; label: string; dark?: boolean }) {
  return (
    <p className={cn("mb-4 flex items-center gap-2 text-xs font-bold tracking-wider", dark ? "text-white/80" : "text-primary")}>
      <span className={cn("rounded-full px-2 py-0.5", dark ? "bg-white/15 text-white" : "bg-primary-light")}>{no}</span>
      {label}
    </p>
  );
}

function SectionHeading({
  no,
  label,
  title,
  desc,
  dark,
}: {
  no: string;
  label: string;
  title: string;
  desc?: string;
  dark?: boolean;
}) {
  return (
    <div className="home-reveal max-w-2xl">
      <Eyebrow no={no} label={label} dark={dark} />
      <h2 className={cn("text-2xl font-extrabold tracking-tight sm:text-4xl", dark ? "text-white" : "text-foreground")}>
        {title}
      </h2>
      {desc && (
        <p className={cn("mt-3 text-sm leading-relaxed sm:text-base", dark ? "text-white/75" : "text-muted")}>{desc}</p>
      )}
    </div>
  );
}

/** 화면 너비 전체에 배경을 깔고, 내용은 가운데 6xl 폭에 둔다. */
function HomePage({
  id,
  className,
  innerClassName,
  children,
}: {
  id: string;
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} data-home-page className={cn("relative overflow-hidden px-4 sm:px-6", className)}>
      <div className={cn("relative mx-auto max-w-6xl pb-10 pt-10 sm:py-24", innerClassName)}>{children}</div>
    </section>
  );
}

export default function Home() {
  return (
    <div className="break-keep">
      <HomeSectionPager sections={HOME_PAGES} />

      {/* HOME — 은은한 인디고 번짐 + 점 격자 배경 */}
      <section id="home-top" data-home-page className="relative overflow-hidden bg-background">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(rgba(75,71,224,0.25)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[-160px] h-[560px] w-[900px] -translate-x-1/2 rounded-full blur-3xl"
          style={{
            background: "radial-gradient(closest-side, rgba(75,71,224,0.22), rgba(75,71,224,0.08) 55%, transparent)",
          }}
        />
        {/* A·U·R·A·AURA·오라·사업단 — 마우스로 끌어 옮길 수 있는 배경 단어(새로고침하면 기본 위치) */}
        <HomeHeroWords />
        {/* 본문은 단어 위에 그리되, 글자 사이 빈 곳으로 뒤의 단어를 잡을 수 있게 링크·버튼만 클릭을 받는다(globals.css .home-hero-content). */}
        <div className="home-hero-content relative z-10 mx-auto max-w-4xl px-4 pb-20 pt-16 text-center sm:px-6 sm:pb-28 sm:pt-24">
          <p className="home-reveal mx-auto inline-flex items-center gap-2 rounded-full border border-primary/20 bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-primary backdrop-blur">
            국립순천대학교 AI인재양성부트캠프사업단
          </p>
          <h1 className="home-reveal mt-6 text-4xl font-extrabold tracking-tight text-foreground sm:text-7xl">
            A.U.R.A <span className="text-primary">마일리지</span>
          </h1>
          <p className="home-reveal mx-auto mt-6 max-w-2xl text-sm leading-relaxed text-muted sm:text-lg">
            교육 참여, 활동, 성과에 따라 부여되는 점수로, 장학금(학기별 최대 150만원, 비참여학과
            100만원)으로 환산됩니다. 마일리지 조회부터 신청, 중고급 이수 신청까지 한 곳에서.
          </p>
          <div className="home-reveal mt-9 flex flex-wrap justify-center gap-3">
            <Link href="/apply">
              <Button size="lg">
                <ClipboardList size={18} /> 마일리지 신청
              </Button>
            </Link>
            <Link href="/apply-advanced">
              <Button size="lg" variant="outline">
                <GraduationCap size={18} /> 중고급 이수 신청
              </Button>
            </Link>
          </div>
          <Link
            href="/privacy-consent"
            className="home-reveal mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-primary"
          >
            <ShieldCheck size={16} /> 개인정보 동의 확인
          </Link>
          <dl className="home-reveal mx-auto mt-8 grid sm:mt-12 max-w-xl grid-cols-3 divide-x divide-border rounded-2xl border border-border/70 bg-white/80 py-4 backdrop-blur">
            {HERO_STATS.map((s) => (
              <div key={s.label.join(" ")} className="px-2">
                <dt className="text-[11px] font-semibold leading-snug text-muted sm:text-xs">
                  {/* 휴대폰에서는 두 줄로 나눠 단어 중간에서 끊기지 않게 */}
                  <span className="block sm:inline">{s.label[0]}</span> <span className="block sm:inline">{s.label[1]}</span>
                </dt>
                <dd className="mt-1 text-lg font-extrabold tracking-tight text-foreground sm:text-2xl">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 01 A.U.R.A란? — 흰 배경 */}
      <HomePage id="home-about" className="bg-white">
        <SectionHeading
          no="01"
          label="ABOUT"
          title="A.U.R.A 마일리지란?"
          desc="AI인재양성부트캠프 활동에 참여하고 성장할수록 쌓이는 점수입니다. 사업과 직접 관련된 활동만 인정되며, 관련 없는 자격증·경진대회·인턴십 등은 제외됩니다."
        />
        <div className="home-reveal home-reveal-late mt-6 grid grid-cols-2 gap-3 sm:mt-10 sm:gap-4 lg:grid-cols-4">
          {AURA_LETTERS.map(({ word, title, desc, Icon }, i) => (
            <Card
              key={i}
              className="group relative flex flex-col overflow-hidden bg-background p-4 sm:p-6 transition hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -right-2 -top-5 select-none text-8xl font-black text-primary/[0.07] transition group-hover:text-primary/[0.14]"
              >
                {word[0]}
              </span>
              <span className="flex h-9 w-9 items-center sm:h-11 sm:w-11 justify-center rounded-xl bg-primary text-white">
                <Icon size={20} />
              </span>
              <p className="mt-4 text-xl sm:mt-6 sm:text-2xl font-extrabold tracking-tight text-foreground">
                <span className="text-primary">{word[0]}</span>
                {word.slice(1)}
              </p>
              <p className="mt-1 text-sm font-semibold text-foreground/80">{title}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:mt-2 sm:text-sm">{desc}</p>
            </Card>
          ))}
        </div>
      </HomePage>

      {/* 02 이용 방법 — 연한 인디고 그라데이션 */}
      <HomePage id="home-howto" className="bg-[linear-gradient(180deg,#eceefe_0%,#dfe3fc_100%)]">
        <SectionHeading
          no="02"
          label="HOW TO"
          title="이용 방법"
          desc="확인하고, 신청하고, 이수까지. 세 단계면 충분합니다."
        />
        <div className="home-reveal home-reveal-late relative mt-6 grid gap-3 sm:mt-10 sm:gap-4 md:grid-cols-3">
          {/* 단계를 잇는 점선(넓은 화면) */}
          <div
            aria-hidden
            className="pointer-events-none absolute left-[16%] right-[16%] top-[46px] hidden border-t-2 border-dashed border-primary/25 md:block"
          />
          {USAGE_STEPS.map(({ href, title, desc, Icon }, i) => (
            <Link key={href} href={href} className="group relative">
              <Card className="flex h-full flex-col p-4 transition sm:p-6 group-hover:-translate-y-1 group-hover:border-primary/40 group-hover:shadow-lg">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center sm:h-11 sm:w-11 justify-center rounded-xl bg-primary text-white">
                    <Icon size={20} />
                  </span>
                  <span className="text-3xl font-black sm:text-4xl tracking-tight text-primary/15">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <p className="mt-3 text-base font-bold sm:mt-5 sm:text-lg text-foreground">{title}</p>
                <p className="mt-1.5 flex-1 text-xs sm:mt-2 sm:text-sm leading-relaxed text-muted">{desc}</p>
                <span className="mt-3 inline-flex items-center max-sm:hidden sm:mt-6 gap-1.5 text-sm font-semibold text-primary">
                  바로가기 <ArrowRight size={15} className="transition group-hover:translate-x-1" />
                </span>
              </Card>
            </Link>
          ))}
        </div>
      </HomePage>

      {/* 03 중고급 이수자 — 진한 인디고 배경으로 강조 */}
      <HomePage
        id="home-advanced"
        className="bg-[linear-gradient(135deg,#2a2690_0%,#3632b8_45%,#4b47e0_100%)]"
        innerClassName="grid gap-4 sm:gap-6 lg:grid-cols-[1fr_1.35fr] lg:gap-8"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-40 -top-40 h-[420px] w-[420px] rounded-full bg-white/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-4 sm:gap-6">
          <SectionHeading
            dark
            no="03"
            label="ADVANCED TRACK"
            title="중고급 이수자 신청"
            desc="참여학과(인공지능공학·전기공학·전자공학전공) 학생을 위한 별도 트랙입니다. 아래 조건을 모두 채우고 사업단 승인을 받으면, 마일리지와는 별개로 장학금이 지급됩니다."
          />
          <div className="home-reveal home-reveal-late mt-auto rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur sm:p-6">
            <p className="text-xl font-extrabold tracking-tight text-white">
              내가 요건을 충족했는지
              <br />
              먼저 확인해보세요
            </p>
            <p className="mt-2 text-sm text-white/70 max-sm:hidden">이수 과목과 성적증명서를 보내면 사업단이 신청 전에 요건을 확인해드려요.</p>
            <Link href="/apply-advanced/eligibility-check" className="mt-4 block sm:mt-5">
              <Button size="lg" variant="white" className="w-full">
                요건 확인하기
              </Button>
            </Link>
          </div>
        </div>

        <Card className="home-reveal home-reveal-late relative flex flex-col p-5 shadow-2xl sm:p-8">
          <p className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">신청 조건</p>
          <p className="mt-2 text-sm text-muted">아래 조건을 모두 충족해야 합니다.</p>
          <ul className="mt-4 flex flex-col gap-3 sm:mt-6 sm:gap-4">
            {ADVANCED_REQUIREMENTS.map((r) => (
              <li key={r.label} className="flex gap-3">
                <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-primary" />
                <div>
                  <p className="font-semibold text-foreground">
                    {r.label} <span className="text-primary">{r.count}</span>
                  </p>
                  {r.hint && <p className="mt-0.5 text-sm text-muted">{r.hint}</p>}
                </div>
              </li>
            ))}
          </ul>
          <Link
            href="/apply-advanced"
            className="group mt-6 flex items-center justify-between rounded-2xl bg-primary-light px-5 py-4 sm:mt-8 sm:px-6 sm:py-5 transition hover:bg-primary hover:text-white"
          >
            <div>
              <p className="text-xs font-semibold text-primary group-hover:text-white/80">별도 장학금</p>
              <p className="mt-1 text-2xl font-extrabold tracking-tight text-foreground group-hover:text-white sm:text-4xl">
                150만원
              </p>
            </div>
            <ArrowRight size={22} className="text-primary transition group-hover:translate-x-1 group-hover:text-white" />
          </Link>
        </Card>
      </HomePage>

      {/* 04 신청 시 꼭 확인하세요 — 흰 배경 */}
      <HomePage id="home-notice" className="bg-white" innerClassName="grid gap-8 lg:grid-cols-[1fr_1.6fr]">
        <div className="home-reveal">
          <Eyebrow no="04" label="NOTICE" />
          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl">
            신청 전<br className="hidden lg:block" /> 꼭 확인하세요
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted sm:text-base">
            반려나 지급 누락이 없도록, 신청하기 전에 아래 {NOTICES.length}가지를 확인해주세요.
          </p>
        </div>
        <div className="home-reveal home-reveal-late flex flex-col gap-2 sm:gap-3">
          {NOTICES.map((n, i) => (
            <details
              key={n.title}
              open={i === 0}
              className="group rounded-2xl border border-border/70 bg-background px-5 py-4 transition open:border-primary/30 open:bg-white open:shadow-md sm:px-6"
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-light text-xs font-bold text-primary transition group-open:bg-primary group-open:text-white">
                  {i + 1}
                </span>
                <span className="flex-1">{n.title}</span>
                <Plus size={18} className="shrink-0 text-muted transition group-open:rotate-45" />
              </summary>
              <p className="mt-2.5 pl-10 text-sm leading-relaxed text-muted">{n.body}</p>
            </details>
          ))}
        </div>
      </HomePage>

      {/* 05 점수표 — 연한 인디고 → 기본 배경, 표는 처음 모양 그대로 */}
      <HomePage id="home-table" className="bg-[linear-gradient(180deg,#eceefe_0%,#f5f7fb_100%)]" innerClassName="pb-12 sm:pb-16">
        <SectionHeading no="05" label="A.U.R.A TABLE" title="마일리지 점수표" desc="활동별로 부여되는 마일리지입니다." />
        <Card className="home-reveal home-reveal-late mt-8 overflow-x-auto p-0">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-surface text-muted">
                <th className="px-5 py-3.5 font-semibold">구분</th>
                <th className="px-5 py-3.5 font-semibold">세부 활동</th>
                <th className="px-5 py-3.5 text-right font-semibold">마일리지</th>
              </tr>
            </thead>
            <tbody>
              {MILEAGE_SCORE_TABLE.map((row, i) => (
                <tr key={i} className="border-b border-border/70 last:border-0">
                  <td className="whitespace-nowrap px-5 py-2.5 font-semibold text-muted">{row.group}</td>
                  <td className="px-5 py-2.5">{row.label}</td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-right font-bold text-foreground">{row.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </HomePage>
    </div>
  );
}
