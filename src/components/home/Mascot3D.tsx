"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils/cn";

export type MascotId = "volty" | "coreni" | "physical";

/** 사업단 마스코트 — public/mascots/*.webp (원본 3D 렌더에서 흰 배경·바닥 그림자를 지운 이미지). */
export const MASCOTS: Record<MascotId, { src: string; name: string; aspect: number }> = {
  volty: { src: "/mascots/volty.webp", name: "볼티", aspect: 596 / 640 },
  coreni: { src: "/mascots/coreni.webp", name: "코어니", aspect: 414 / 640 },
  physical: { src: "/mascots/physical.webp", name: "피지컬", aspect: 480 / 640 },
};

/** 뒤로 겹쳐 두께를 만드는 층 수·간격(px) — 평평한 이미지가 옆으로 돌 때 두께가 보여 입체로 보인다. */
const DEPTH_LAYERS = 12;
const LAYER_GAP = 1.1;

/**
 * 3D로 움직이는 마스코트 한 명.
 * - 늘 천천히 떠오르며 좌우로 몸을 돌린다(globals.css .mascot-float/.mascot-sway, 움직임 줄이기 설정이면 멈춘다).
 * - 같은 이미지를 어둡게 해 뒤로 여러 겹 쌓아(translateZ) 돌 때 두께가 보이게 한다. 뒤로 돌면 뒷면(좌우 반전)이 보인다.
 * - 마우스를 올리면 커서 쪽으로 기운다.
 * - lean(끄는 방향 기울기), spin(한 바퀴 돈 횟수), turn(손으로 돌린 각도)은 부모가 정한다.
 */
export function Mascot3D({
  id,
  className,
  lean = 0,
  spin = 0,
  turn = 0,
  turning = false,
  paused = false,
  delay = 0,
}: {
  id: MascotId;
  /** 너비를 정하는 클래스 (높이는 이미지 비율로) */
  className?: string;
  lean?: number;
  spin?: number;
  turn?: number;
  /** 손으로 돌리는 중 — 전환 없이 바로 따라온다 */
  turning?: boolean;
  paused?: boolean;
  delay?: number;
}) {
  const m = MASCOTS[id];
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  // spin이 바뀐 직후 잠깐만 느린 전환을 쓴다 — 렌더 중에 이전 값과 비교해 상태를 맞춘다.
  const [lastSpin, setLastSpin] = useState(spin);
  const [spinning, setSpinning] = useState(false);
  if (spin !== lastSpin) {
    setLastSpin(spin);
    setSpinning(true);
  }
  useEffect(() => {
    if (!spinning) return;
    const t = setTimeout(() => setSpinning(false), 1000);
    return () => clearTimeout(t);
  }, [spinning, spin]);

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || turning) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    setTilt({ x: -py * 24, y: px * 30 });
  }

  const still = paused || turning;
  const ry = (turning ? 0 : tilt.y) + lean + spin * 360 + turn;
  return (
    <div
      className={cn("mascot-scene relative", className)}
      style={{ aspectRatio: `${m.aspect}` }}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
    >
      <div className={cn("mascot-float h-full w-full", still && "mascot-paused")} style={{ animationDelay: `${delay}s` }}>
        <div className={cn("mascot-sway h-full w-full", still && "mascot-paused")} style={{ animationDelay: `${delay}s` }}>
          <div
            className="mascot-3d relative h-full w-full"
            style={{
              transform: `rotateX(${turning ? 0 : tilt.x}deg) rotateY(${ry}deg) rotateZ(${-lean / 4}deg)`,
              // 손으로 돌리는 중엔 바로, 한 바퀴 돌 때는 천천히 감속, 그 밖(기울기·끌기)은 살짝 부드럽게
              transition: turning
                ? "none"
                : spinning
                  ? "transform 1s cubic-bezier(0.2, 0.8, 0.2, 1)"
                  : "transform 0.3s ease-out",
            }}
          >
            {Array.from({ length: DEPTH_LAYERS }, (_, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={m.src}
                alt=""
                aria-hidden
                draggable={false}
                className="absolute inset-0 h-full w-full select-none"
                style={{
                  transform: `translateZ(${-(i + 1) * LAYER_GAP}px)`,
                  // 가운데 층일수록 어둡게 — 옆면이 그늘진 두께처럼 보이게
                  filter: `brightness(${0.62 + Math.abs(i - (DEPTH_LAYERS - 1) / 2) * 0.03})`,
                }}
              />
            ))}
            {/* 앞면 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={m.src}
              alt={m.name}
              draggable={false}
              className="absolute inset-0 h-full w-full select-none"
              style={{ transform: "translateZ(0.5px)" }}
            />
            {/* 뒷면 — 맨 뒤 층에 한 번 더, 뒤로 돌았을 때 또렷하게 보이도록 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={m.src}
              alt=""
              aria-hidden
              draggable={false}
              className="absolute inset-0 h-full w-full select-none"
              style={{ transform: `translateZ(${-(DEPTH_LAYERS + 1) * LAYER_GAP}px)`, filter: "brightness(0.95)" }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 손으로 돌릴 때 이 거리(px) 안에서 떼면 "누르기"로 본다. */
const TAP_SLOP = 6;

/**
 * 섹션 곳곳에 두는 마스코트 — 좌우로 잡아 돌리면 턴테이블처럼 360° 돌고, 놓으면 관성으로 조금 더 돌다 멈춘다.
 * 그냥 누르면 한 바퀴 돈다. 마우스를 올리면 커서 쪽으로 기운다.
 */
export function HomeMascot({ id, className, delay }: { id: MascotId; className?: string; delay?: number }) {
  const [spin, setSpin] = useState(0);
  const [turn, setTurn] = useState(0);
  const [turning, setTurning] = useState(false);
  const drag = useRef<{ pointerId: number; startX: number; lastX: number; lastT: number; v: number; moved: boolean } | null>(
    null
  );
  const raf = useRef<number | null>(null);

  useEffect(() => () => {
    if (raf.current) cancelAnimationFrame(raf.current);
  }, []);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (raf.current) cancelAnimationFrame(raf.current);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 캡처 실패해도 마스코트 위에서는 계속 돌릴 수 있다.
    }
    drag.current = { pointerId: e.pointerId, startX: e.clientX, lastX: e.clientX, lastT: performance.now(), v: 0, moved: false };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) > TAP_SLOP) {
      d.moved = true;
      setTurning(true);
    }
    if (!d.moved) return;
    const now = performance.now();
    const dx = e.clientX - d.lastX;
    const deg = dx * 0.9;
    // 최근 움직임 속도(도/ms)를 부드럽게 기억해 두었다가 놓을 때 관성으로 쓴다.
    d.v = d.v * 0.5 + (deg / Math.max(1, now - d.lastT)) * 0.5;
    d.lastX = e.clientX;
    d.lastT = now;
    setTurn((t) => t + deg);
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!d.moved) {
      if (e.type === "pointerup") setSpin((s) => s + 1);
      return;
    }
    // 관성: 놓을 때 속도로 조금 더 돌다가 서서히 멈춘다. 멈추면 가장 가까운 정면(360°의 배수)으로 돌아온다.
    let v = Math.max(-2.5, Math.min(2.5, d.v)) * 16; // 도/프레임
    const step = () => {
      v *= 0.94;
      if (Math.abs(v) < 0.3) {
        raf.current = null;
        setTurning(false);
        setTurn((t) => Math.round(t / 360) * 360);
        return;
      }
      setTurn((t) => t + v);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }

  return (
    <div
      aria-hidden
      className={cn("home-mascot-spot cursor-grab touch-pan-y select-none active:cursor-grabbing", className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <Mascot3D id={id} spin={spin} turn={turn} turning={turning} delay={delay} className="w-full" />
    </div>
  );
}
