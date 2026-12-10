"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils/cn";
import { Mascot3D, type MascotId } from "@/components/home/Mascot3D";

/**
 * 홈 첫 화면 배경의 장식 글자 A·U·R·A와 사업단 마스코트(볼티·코어니·피지컬).
 * - 마스코트도 글자와 똑같이 끌어 옮길 수 있고, 끄는 방향으로 몸을 기울이며, 끌지 않고 누르면 한 바퀴 돈다.
 * - 처음(새로고침 포함)에는 아래 기본 위치에 놓인다 — 위치는 저장하지 않는다.
 * - 마우스나 손가락으로 잡아 끌면 홈 첫 화면 안에서만 움직인다(가장자리에서 멈춘다). 잡은 글자는 맨 앞으로 온다.
 * - 본문 글자·버튼 뒤에 깔리는 배경이다. 본문 영역은 pointer-events를 꺼 두어 글자 사이 빈 곳으로도 글자를 잡을 수 있다.
 * - 글자 위에서 시작한 터치는 끌기로 쓰고(touch-action: none), 그 밖의 곳에서는 평소처럼 스크롤된다.
 * 위치는 글자 "가운데"를 기준으로 화면 너비·높이의 %로 둬서 창 크기가 바뀌어도 배치 비율이 유지된다.
 */
type Word = {
  id: string;
  text: string;
  /** 기본 위치(글자 가운데) — 홈 첫 화면 너비·높이의 % */
  x: number;
  y: number;
  rotate: number;
  /** 그라데이션 방향(도) */
  angle: number;
  size: string;
  /** 둥실 떠 있는 움직임의 시작 지연(초) — 글자마다 엇갈리게 */
  delay: number;
};

const WORDS: Word[] = [
  { id: "a1", text: "A", x: 12, y: 27, rotate: -9, angle: 160, size: "text-[clamp(5rem,15vw,13rem)]", delay: 0 },
  { id: "u", text: "U", x: 85, y: 24, rotate: 7, angle: 200, size: "text-[clamp(4.5rem,12vw,10rem)]", delay: 1.2 },
  { id: "r", text: "R", x: 20, y: 75, rotate: 8, angle: 150, size: "text-[clamp(4.5rem,13vw,11rem)]", delay: 0.6 },
  { id: "a2", text: "A", x: 87, y: 74, rotate: -6, angle: 210, size: "text-[clamp(5rem,14vw,12rem)]", delay: 1.8 },
];

/** 글자 사이사이에 서 있는 마스코트 — 위치는 글자와 같은 방식(가운데 기준 %). */
type MascotItem = { id: string; mascot: MascotId; x: number; y: number; width: string; delay: number };

const MASCOT_ITEMS: MascotItem[] = [
  { id: "m-volty", mascot: "volty", x: 10, y: 51, width: "w-[clamp(4.5rem,11vw,9.5rem)]", delay: 0.4 },
  { id: "m-coreni", mascot: "coreni", x: 88, y: 49, width: "w-[clamp(3.8rem,8.5vw,7.5rem)]", delay: 1.5 },
  { id: "m-physical", mascot: "physical", x: 70, y: 90, width: "w-[clamp(4rem,9vw,8rem)]", delay: 2.6 },
];

const ALL_IDS = [...WORDS.map((w) => w.id), ...MASCOT_ITEMS.map((m) => m.id)];
const DEFAULT_POS = Object.fromEntries([...WORDS, ...MASCOT_ITEMS].map((w) => [w.id, { x: w.x, y: w.y }]));

/** 끌기를 "누르기"로 볼 최대 이동 거리(px) */
const TAP_SLOP = 6;

type Pos = { x: number; y: number };

export function HomeHeroWords() {
  const layerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Record<string, Pos>>(() => DEFAULT_POS);
  // 뒤에 있을수록 먼저 — 잡은 글자를 맨 뒤(=맨 앞에 그려짐)로 옮긴다.
  const [order, setOrder] = useState<string[]>(() => ALL_IDS);
  const [dragging, setDragging] = useState<string | null>(null);
  const drag = useRef<{
    id: string;
    pointerId: number;
    offX: number;
    offY: number;
    w: number;
    h: number;
    startX: number;
    startY: number;
    lastX: number;
    moved: boolean;
  } | null>(null);
  // 마스코트: 끄는 방향으로 기울기(도), 누를 때마다 한 바퀴씩
  const [lean, setLean] = useState<Record<string, number>>({});
  const [spin, setSpin] = useState<Record<string, number>>({});
  const leanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>, id: string) {
    if (drag.current) return; // 두 번째 손가락은 무시
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault(); // 글자 선택·이미지 끌기 방지
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId); // 손가락이 글자 밖으로 빨리 나가도 계속 따라오게
    } catch {
      // 이미 끝난 포인터 등 — 캡처 없이도 글자 위에서는 끌린다.
    }
    const r = el.getBoundingClientRect();
    drag.current = {
      id,
      pointerId: e.pointerId,
      offX: e.clientX - (r.left + r.width / 2),
      offY: e.clientY - (r.top + r.height / 2),
      w: r.width,
      h: r.height,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      moved: false,
    };
    setDragging(id);
    setOrder((o) => [...o.filter((x) => x !== id), id]);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const layer = layerRef.current;
    if (!d || !layer || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > TAP_SLOP) d.moved = true;
    // 마스코트는 움직인 만큼 그 방향으로 기울고, 손을 멈추면 곧 바로 선다.
    const dx = e.clientX - d.lastX;
    d.lastX = e.clientX;
    if (d.id.startsWith("m-")) {
      const id = d.id;
      setLean((l) => ({ ...l, [id]: Math.max(-35, Math.min(35, (l[id] ?? 0) * 0.6 + dx * 2.2)) }));
      if (leanTimer.current) clearTimeout(leanTimer.current);
      leanTimer.current = setTimeout(() => setLean((l) => ({ ...l, [id]: 0 })), 140);
    }
    const L = layer.getBoundingClientRect();
    // 글자가 홈 첫 화면 밖으로 나가지 않게 가운데 좌표를 가둔다(글자가 화면보다 크면 가운데에 둔다).
    const clamp = (v: number, half: number, size: number) =>
      half * 2 >= size ? size / 2 : Math.min(Math.max(v, half), size - half);
    const cx = clamp(e.clientX - d.offX - L.left, d.w / 2, L.width);
    const cy = clamp(e.clientY - d.offY - L.top, d.h / 2, L.height);
    setPos((p) => ({ ...p, [d.id]: { x: (cx / L.width) * 100, y: (cy / L.height) * 100 } }));
  }

  function endDrag(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current = null;
    setDragging(null);
    if (d.id.startsWith("m-")) {
      if (leanTimer.current) clearTimeout(leanTimer.current);
      setLean((l) => ({ ...l, [d.id]: 0 }));
      // 끌지 않고 눌렀다 떼면 한 바퀴 돈다(취소된 포인터는 제외).
      if (!d.moved && e.type === "pointerup") setSpin((sp) => ({ ...sp, [d.id]: (sp[d.id] ?? 0) + 1 }));
    }
  }

  return (
    <div ref={layerRef} aria-hidden className="absolute inset-0 z-0 select-none">
      {WORDS.map((w) => {
        const p = pos[w.id];
        const active = dragging === w.id;
        return (
          <div
            key={w.id}
            onPointerDown={(e) => onPointerDown(e, w.id)}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className={cn("absolute touch-none whitespace-nowrap", active ? "cursor-grabbing" : "cursor-grab")}
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              transform: `translate(-50%, -50%) rotate(${w.rotate}deg)`,
              zIndex: order.indexOf(w.id) + 1,
            }}
          >
            <div className="home-reveal">
              <div
                className={cn("home-word-float", active && "home-word-dragging")}
                style={{ animationDelay: `${w.delay}s` }}
              >
                <span
                  className={cn(
                    "block bg-clip-text font-black leading-none text-transparent transition-[filter] duration-300",
                    "hover:[filter:drop-shadow(0_6px_18px_rgba(75,71,224,0.3))]",
                    active && "[filter:drop-shadow(0_10px_24px_rgba(75,71,224,0.4))]",
                    w.size
                  )}
                  style={{
                    backgroundImage: `linear-gradient(${w.angle}deg, rgba(75, 71, 224, 0.62), rgba(75, 71, 224, 0.26))`,
                  }}
                >
                  {w.text}
                </span>
              </div>
            </div>
          </div>
        );
      })}
      {MASCOT_ITEMS.map((m) => {
        const p = pos[m.id];
        const active = dragging === m.id;
        return (
          <div
            key={m.id}
            onPointerDown={(e) => onPointerDown(e, m.id)}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className={cn("absolute touch-none", m.width, active ? "cursor-grabbing" : "cursor-grab")}
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              transform: `translate(-50%, -50%) scale(${active ? 1.08 : 1})`,
              transition: "transform 0.2s ease-out",
              zIndex: order.indexOf(m.id) + 1,
            }}
          >
            <div className="home-reveal">
              <Mascot3D
                id={m.mascot}
                lean={lean[m.id] ?? 0}
                spin={spin[m.id] ?? 0}
                paused={active}
                delay={m.delay}
                className="w-full"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
