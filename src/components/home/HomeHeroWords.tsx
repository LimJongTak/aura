"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils/cn";

/**
 * 홈 첫 화면 배경의 장식 글자 A·U·R·A.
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

type Pos = { x: number; y: number };

export function HomeHeroWords() {
  const layerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Record<string, Pos>>(() =>
    Object.fromEntries(WORDS.map((w) => [w.id, { x: w.x, y: w.y }]))
  );
  // 뒤에 있을수록 먼저 — 잡은 글자를 맨 뒤(=맨 앞에 그려짐)로 옮긴다.
  const [order, setOrder] = useState<string[]>(() => WORDS.map((w) => w.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const drag = useRef<{ id: string; pointerId: number; offX: number; offY: number; w: number; h: number } | null>(null);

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
    };
    setDragging(id);
    setOrder((o) => [...o.filter((x) => x !== id), id]);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const layer = layerRef.current;
    if (!d || !layer || e.pointerId !== d.pointerId) return;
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
    </div>
  );
}
