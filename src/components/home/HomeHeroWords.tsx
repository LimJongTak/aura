"use client";

import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils/cn";

/**
 * 홈 첫 화면 배경의 장식 단어 7개(A·U·R·A·AURA·오라·AI인재양성부트캠프사업단).
 * - 처음(새로고침 포함)에는 아래 기본 위치에 놓인다 — 위치는 저장하지 않는다.
 * - 마우스로 잡아 끌면 홈 첫 화면 안에서만 움직인다(가장자리에서 멈춘다). 잡은 단어는 맨 앞으로 온다.
 * - 본문 글자·버튼 뒤에 깔리는 배경이다. 본문 영역은 pointer-events를 꺼 두어 글자 사이 빈 곳으로도 단어를 잡을 수 있다.
 * - 휴대폰 터치로는 끌지 않는다(끌기가 페이지 스크롤을 막지 않게). 장식이라 스크린리더에서는 숨긴다.
 * 위치는 단어 "가운데"를 기준으로 화면 너비·높이의 %로 둬서 창 크기가 바뀌어도 배치 비율이 유지된다.
 */
type Word = {
  id: string;
  text: string;
  /** 기본 위치(단어 가운데) — 홈 첫 화면 너비·높이의 % */
  x: number;
  y: number;
  rotate: number;
  className: string;
  style?: CSSProperties;
  /** 둥실 떠 있는 움직임의 시작 지연(초) — 단어마다 엇갈리게 */
  delay: number;
};

const OUTLINE = "1.5px rgba(75, 71, 224, 0.28)";

const WORDS: Word[] = [
  {
    id: "a1",
    text: "A",
    x: 12,
    y: 27,
    rotate: -9,
    delay: 0,
    className:
      "text-[clamp(6rem,15vw,13rem)] font-black leading-none text-transparent bg-clip-text bg-[linear-gradient(160deg,rgba(75,71,224,0.30),rgba(75,71,224,0.06))]",
  },
  {
    id: "u",
    text: "U",
    x: 21,
    y: 75,
    rotate: 7,
    delay: 1.2,
    className: "text-[clamp(5rem,12vw,10rem)] font-black leading-none text-transparent",
    style: { WebkitTextStroke: OUTLINE },
  },
  {
    id: "r",
    text: "R",
    x: 85,
    y: 24,
    rotate: 8,
    delay: 0.6,
    className: "text-[clamp(5.5rem,13vw,11rem)] font-black leading-none text-transparent",
    style: { WebkitTextStroke: OUTLINE },
  },
  {
    id: "a2",
    text: "A",
    x: 87,
    y: 74,
    rotate: -6,
    delay: 1.8,
    className:
      "text-[clamp(6rem,14vw,12rem)] font-black leading-none text-transparent bg-clip-text bg-[linear-gradient(200deg,rgba(75,71,224,0.28),rgba(75,71,224,0.05))]",
  },
  {
    id: "aura",
    text: "AURA",
    x: 50,
    y: 87,
    rotate: 0,
    delay: 2.4,
    className: "text-[clamp(3.5rem,11vw,9.5rem)] font-black leading-none tracking-[0.18em] text-transparent",
    style: { WebkitTextStroke: "1.5px rgba(75, 71, 224, 0.16)" },
  },
  {
    id: "ora",
    text: "오라",
    x: 11,
    y: 52,
    rotate: -4,
    delay: 0.9,
    className: "text-[clamp(2.5rem,6vw,5rem)] font-extrabold leading-none text-primary/[0.13]",
  },
  {
    id: "bootcamp",
    text: "AI인재양성부트캠프사업단",
    x: 92,
    y: 49,
    rotate: 0,
    delay: 1.5,
    className:
      "text-[clamp(0.8rem,1.1vw,1rem)] font-bold leading-none tracking-[0.35em] text-primary/[0.32] [writing-mode:vertical-rl]",
  },
];

type Pos = { x: number; y: number };

export function HomeHeroWords() {
  const layerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Record<string, Pos>>(() =>
    Object.fromEntries(WORDS.map((w) => [w.id, { x: w.x, y: w.y }]))
  );
  // 뒤에 있을수록 먼저 — 잡은 단어를 맨 뒤(=맨 앞에 그려짐)로 옮긴다.
  const [order, setOrder] = useState<string[]>(() => WORDS.map((w) => w.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const drag = useRef<{ id: string; offX: number; offY: number; w: number; h: number } | null>(null);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>, id: string) {
    if (e.pointerType === "touch" || e.button !== 0) return;
    e.preventDefault(); // 글자 선택·이미지 끌기 방지
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    drag.current = {
      id,
      offX: e.clientX - (r.left + r.width / 2),
      offY: e.clientY - (r.top + r.height / 2),
      w: r.width,
      h: r.height,
    };
    setDragging(id);
    setOrder((o) => [...o.filter((x) => x !== id), id]);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const layer = layerRef.current;
    if (!d || !layer) return;
    const L = layer.getBoundingClientRect();
    // 단어가 홈 첫 화면 밖으로 나가지 않게 가운데 좌표를 가둔다(단어가 화면보다 크면 가운데에 둔다).
    const clamp = (v: number, half: number, size: number) =>
      half * 2 >= size ? size / 2 : Math.min(Math.max(v, half), size - half);
    const cx = clamp(e.clientX - d.offX - L.left, d.w / 2, L.width);
    const cy = clamp(e.clientY - d.offY - L.top, d.h / 2, L.height);
    setPos((p) => ({ ...p, [d.id]: { x: (cx / L.width) * 100, y: (cy / L.height) * 100 } }));
  }

  function endDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current = null;
    setDragging(null);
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
            className={cn(
              "absolute whitespace-nowrap",
              "md:cursor-grab",
              active && "md:cursor-grabbing"
            )}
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
                    "block transition-[filter,opacity] duration-300 hover:opacity-100 hover:[filter:drop-shadow(0_6px_18px_rgba(75,71,224,0.25))]",
                    active ? "opacity-100 [filter:drop-shadow(0_10px_24px_rgba(75,71,224,0.35))]" : "opacity-90",
                    w.className
                  )}
                  style={w.style}
                >
                  {w.text}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
