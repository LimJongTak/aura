import Link from "next/link";
import {
  ArrowRight,
  Award,
  BrainCircuit,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  HandHeart,
  LayoutDashboard,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MILEAGE_SCORE_TABLE } from "@/lib/constants/mileageScoreTable";
import type { ActivityGroup } from "@/types/models";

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

/** 점수표 구분별 아이콘·한 줄 설명 — A.U.R.A 네 단계와 맞춰 읽히도록. */
const SCORE_GROUP_META: Record<ActivityGroup, { Icon: LucideIcon; desc: string }> = {
  AI기반참여: { Icon: BrainCircuit, desc: "교육·프로그램 참여" },
  역량향상: { Icon: Award, desc: "자격증 취득" },
  실전경험: { Icon: Briefcase, desc: "현장실습·산학협력" },
  성과창출: { Icon: Trophy, desc: "경진대회·논문" },
  봉사: { Icon: HandHeart, desc: "사업단 행사 지원" },
  기타: { Icon: Sparkles, desc: "사업단장 인정" },
};

const SCORE_GROUPS = MILEAGE_SCORE_TABLE.reduce<{ group: ActivityGroup; rows: typeof MILEAGE_SCORE_TABLE }[]>(
  (acc, row) => {
    const last = acc[acc.length - 1];
    if (last && last.group === row.group) last.rows.push(row);
    else acc.push({ group: row.group, rows: [row] });
    return acc;
  },
  []
);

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

/** 섹션 위쪽 작은 번호 라벨 — 섹션 사이 구분선과 함께 각 칸의 시작을 알려준다. */
function Eyebrow({ no, label }: { no: string; label: string }) {
  return (
    <p className="mb-4 flex items-center gap-2 text-xs font-bold tracking-wider text-primary">
      <span className="rounded-full bg-primary-light px-2 py-0.5">{no}</span>
      {label}
    </p>
  );
}

function SectionHeading({ no, label, title, desc }: { no: string; label: string; title: string; desc?: string }) {
  return (
    <div className="max-w-2xl">
      <Eyebrow no={no} label={label} />
      <h2 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-4xl">{title}</h2>
      {desc && <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">{desc}</p>}
    </div>
  );
}

export default function HomePage() {
  return (
    <div>
      {/* Hero — 가운데 정렬 큰 제목 + 은은한 배경 번짐(과하지 않게 아주 옅게) */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[-180px] h-[480px] w-[820px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
          style={{
            background:
              "radial-gradient(closest-side, rgba(75,71,224,0.16), rgba(75,71,224,0.06) 55%, transparent)",
          }}
        />
        <div className="relative mx-auto max-w-4xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pb-24 sm:pt-24">
          <h1 className="text-4xl font-extrabold tracking-tight text-foreground sm:text-6xl">
            A.U.R.A <span className="text-primary">마일리지</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-muted sm:text-lg">
            교육 참여, 활동, 성과에 따라 부여되는 점수로, 장학금(학기별 최대 150만원, 비참여학과
            100만원)으로 환산됩니다. 마일리지 조회부터 신청, 중고급 이수 신청까지 한 곳에서.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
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
            className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-primary"
          >
            <ShieldCheck size={16} /> 개인정보 동의 확인
          </Link>
        </div>
      </section>

      <div className="mx-auto max-w-6xl divide-y divide-border px-4 sm:px-6 [&>section]:py-16 sm:[&>section]:py-24 [&>section:first-child]:border-t [&>section:first-child]:border-border [&>section:last-child]:pb-12">
        {/* A.U.R.A란? */}
        <section>
          <SectionHeading
            no="01"
            label="ABOUT"
            title="A.U.R.A 마일리지란?"
            desc="AI인재양성부트캠프 활동에 참여하고 성장할수록 쌓이는 점수입니다. 사업과 직접 관련된 활동만 인정되며, 관련 없는 자격증·경진대회·인턴십 등은 제외됩니다."
          />
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AURA_LETTERS.map(({ word, title, desc, Icon }, i) => (
              <Card key={i} className="relative flex flex-col overflow-hidden">
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-2 -top-5 select-none text-8xl font-black text-primary/[0.06]"
                >
                  {word[0]}
                </span>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-light text-primary">
                  <Icon size={20} />
                </span>
                <p className="mt-6 text-2xl font-extrabold tracking-tight text-foreground">
                  <span className="text-primary">{word[0]}</span>
                  {word.slice(1)}
                </p>
                <p className="mt-1 text-sm font-semibold text-foreground/80">{title}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{desc}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* 이용 방법 */}
        <section>
          <SectionHeading
            no="02"
            label="HOW TO"
            title="이용 방법"
            desc="확인하고, 신청하고, 이수까지. 세 단계면 충분합니다."
          />
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {USAGE_STEPS.map(({ href, title, desc, Icon }, i) => (
              <Link key={href} href={href} className="group">
                <Card className="flex h-full flex-col transition group-hover:-translate-y-0.5 group-hover:border-primary/40">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-light text-primary">
                      <Icon size={20} />
                    </span>
                    <span className="text-xs font-bold tracking-wider text-primary">
                      STEP {String(i + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <p className="mt-5 text-lg font-bold text-foreground">{title}</p>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{desc}</p>
                  <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground transition group-hover:text-primary">
                    바로가기 <ArrowRight size={15} className="transition group-hover:translate-x-0.5" />
                  </span>
                </Card>
              </Link>
            ))}
          </div>
        </section>

        {/* 중고급 이수자 — 목업의 Pricing 섹션 구성 */}
        <section className="grid gap-6 lg:grid-cols-[1fr_1.35fr] lg:gap-8">
          <div className="flex flex-col gap-6">
            <SectionHeading
              no="03"
              label="ADVANCED TRACK"
              title="중고급 이수자 신청"
              desc="참여학과(인공지능공학·전기공학·전자공학전공) 학생을 위한 별도 트랙입니다. 아래 조건을 모두 채우고 사업단 승인을 받으면, 마일리지와는 별개로 장학금이 지급됩니다."
            />
            <Card className="mt-auto">
              <p className="text-xl font-extrabold tracking-tight text-foreground">
                내가 요건을 충족했는지
                <br />
                먼저 확인해보세요
              </p>
              <p className="mt-2 text-sm text-muted">이수 과목과 성적증명서를 보내면 사업단이 신청 전에 요건을 확인해드려요.</p>
              <Link href="/apply-advanced/eligibility-check" className="mt-5 block">
                <Button size="lg" className="w-full">
                  요건 확인하기
                </Button>
              </Link>
            </Card>
          </div>

          <Card className="flex flex-col p-6 sm:p-8">
            <p className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">신청 조건</p>
            <p className="mt-2 text-sm text-muted">아래 조건을 모두 충족해야 합니다.</p>
            <ul className="mt-6 flex flex-col gap-4">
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
              className="group mt-8 flex items-center justify-between rounded-2xl bg-surface px-6 py-5 transition hover:bg-primary-light"
            >
              <div>
                <p className="text-xs font-semibold text-muted">별도 장학금</p>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                  150만원
                </p>
              </div>
              <ArrowRight size={22} className="text-foreground transition group-hover:translate-x-1 group-hover:text-primary" />
            </Link>
          </Card>
        </section>

        {/* 신청 시 꼭 확인하세요 — 목업의 FAQ 섹션 구성 */}
        <section className="grid gap-8 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <Eyebrow no="04" label="NOTICE" />
            <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl">
              신청 전<br className="hidden lg:block" /> 꼭 확인하세요
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted sm:text-base">
              반려나 지급 누락이 없도록, 신청하기 전에 아래 {NOTICES.length}가지를 확인해주세요.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {NOTICES.map((n, i) => (
              <details
                key={n.title}
                open={i === 0}
                className="group rounded-2xl border border-border/70 bg-white px-5 py-4 transition open:border-primary/30 sm:px-6"
              >
                <summary className="flex cursor-pointer list-none items-center gap-3 font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-light text-xs font-bold text-primary">
                    {i + 1}
                  </span>
                  <span className="flex-1">{n.title}</span>
                  <Plus size={18} className="shrink-0 text-muted transition group-open:rotate-45" />
                </summary>
                <p className="mt-2.5 pl-10 text-sm leading-relaxed text-muted">{n.body}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 점수표 */}
        <section>
          <SectionHeading
            no="05"
            label="A.U.R.A TABLE"
            title="마일리지 점수표"
            desc="활동별 마일리지입니다. 신청할 때 세부 활동을 고르면 점수가 자동으로 표시됩니다."
          />
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {SCORE_GROUPS.map(({ group, rows }) => {
              const { Icon, desc } = SCORE_GROUP_META[group];
              return (
                <Card key={group} className="flex flex-col p-0">
                  <div className="flex items-center gap-3 border-b border-border/70 px-5 py-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary">
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-foreground">{group}</p>
                      <p className="text-xs text-muted">{desc}</p>
                    </div>
                  </div>
                  <ul className="flex flex-col px-5 py-2">
                    {rows.map((row) => (
                      <li
                        key={row.label}
                        className="flex items-center justify-between gap-3 border-b border-dashed border-border/70 py-2.5 text-sm last:border-0"
                      >
                        <span className="text-foreground/90">{row.label}</span>
                        <span className="shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-xs font-bold text-primary">
                          {row.score}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
