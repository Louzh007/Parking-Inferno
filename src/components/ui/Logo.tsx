import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import "./Logo.css";

interface LogoProps {
  style?: CSSProperties;
}

// 严格对称的双周期渐变（0%~50% 与 50%~100% 完全一致），配合 background-size: 100% 200% 实现零跳帧无缝向上流淌
const HELL_PARKING_GRADIENT =
  "linear-gradient(180deg, #EE4034 0%, #F59D3C 12.5%, #FFE2A4 25%, #F59D3C 37.5%, #EE4034 50%, #F59D3C 62.5%, #FFE2A4 75%, #F59D3C 87.5%, #EE4034 100%)";

const CANVAS_PAD_X = 16;
const CANVAS_PAD_TOP = 28;
const CANVAS_PAD_BOTTOM = 10;
const FRAME_INTERVAL_MS = 1000 / 30;

interface EmitZone {
  xMin: number;
  xMax: number;
  yBase: number;
  ySpread: number;
  weight: number;
}

interface FireParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  ember: boolean;
  seed: number;
}

function createGlowSprite(
  stops: ReadonlyArray<readonly [number, string]>,
): HTMLCanvasElement {
  const size = 32;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext("2d");
  if (!sctx) return sprite;

  const half = size / 2;
  const grad = sctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, size, size);
  return sprite;
}

function pickZone(zones: EmitZone[]): EmitZone {
  const total = zones.reduce((sum, z) => sum + z.weight, 0);
  let r = Math.random() * total;
  for (const zone of zones) {
    r -= zone.weight;
    if (r <= 0) return zone;
  }
  return zones[zones.length - 1];
}

function spawnParticle(zones: EmitZone[], isEmber: boolean): FireParticle {
  const zone = pickZone(zones);
  const span = Math.max(4, zone.xMax - zone.xMin);
  return {
    x: zone.xMin + Math.random() * span,
    y: zone.yBase - Math.random() * zone.ySpread,
    vx: (Math.random() - 0.5) * (isEmber ? 0.55 : 0.3),
    vy: -(isEmber ? 0.78 + Math.random() * 0.85 : 0.52 + Math.random() * 0.68),
    radius: isEmber ? 1.4 + Math.random() * 1.4 : 7.5 + Math.random() * 7.5,
    life: 0,
    maxLife: isEmber ? 24 + Math.random() * 20 : 19 + Math.random() * 16,
    ember: isEmber,
    seed: Math.random() * Math.PI * 2,
  };
}

function LogoFireCanvas({
  containerRef,
  badgeRef,
  titleRef,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  badgeRef: RefObject<HTMLImageElement | null>;
  titleRef: RefObject<HTMLSpanElement | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 离屏预渲染 3 张极小发光精灵贴图，避免每帧 createRadialGradient 分配
    const hotFlameSprite = createGlowSprite([
      [0, "rgba(255, 240, 155, 0.95)"],
      [0.45, "rgba(255, 134, 30, 0.65)"],
      [1, "rgba(220, 40, 10, 0)"],
    ]);
    const coolFlameSprite = createGlowSprite([
      [0, "rgba(255, 118, 24, 0.88)"],
      [0.55, "rgba(205, 34, 12, 0.52)"],
      [1, "rgba(120, 10, 5, 0)"],
    ]);
    const emberSprite = createGlowSprite([
      [0, "rgba(255, 244, 185, 1)"],
      [0.45, "rgba(255, 160, 45, 0.85)"],
      [1, "rgba(255, 80, 15, 0)"],
    ]);

    let width = 260;
    let height = 78;
    let zones: EmitZone[] = [
      { xMin: CANVAS_PAD_X, xMax: CANVAS_PAD_X + 36, yBase: CANVAS_PAD_TOP + 32, ySpread: 18, weight: 1 },
      { xMin: CANVAS_PAD_X + 56, xMax: width - CANVAS_PAD_X, yBase: CANVAS_PAD_TOP + 32, ySpread: 16, weight: 3 },
    ];

    const measure = () => {
      const box = container.getBoundingClientRect();
      if (box.width < 10 || box.height < 10) {
        width = 0;
        return;
      }

      width = Math.ceil(box.width + CANVAS_PAD_X * 2);
      height = Math.ceil(box.height + CANVAS_PAD_TOP + CANVAS_PAD_BOTTOM);

      // 保持 1x 逻辑像素渲染，配合柔焦火团与极小尺寸，开销极低
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }

      const nextZones: EmitZone[] = [];
      const badgeRect = badgeRef.current?.getBoundingClientRect();
      if (badgeRect && badgeRect.width > 0) {
        nextZones.push({
          xMin: badgeRect.left - box.left + CANVAS_PAD_X + 3,
          xMax: badgeRect.right - box.left + CANVAS_PAD_X - 3,
          yBase: badgeRect.bottom - box.top + CANVAS_PAD_TOP - 4,
          ySpread: Math.max(10, badgeRect.height * 0.55),
          weight: 1.1,
        });
      }

      const titleRect = titleRef.current?.getBoundingClientRect();
      if (titleRect && titleRect.width > 0) {
        nextZones.push({
          xMin: titleRect.left - box.left + CANVAS_PAD_X + 4,
          xMax: titleRect.right - box.left + CANVAS_PAD_X - 4,
          yBase: titleRect.bottom - box.top + CANVAS_PAD_TOP - 3,
          ySpread: Math.max(10, titleRect.height * 0.5),
          weight: 3.2,
        });
      }

      if (nextZones.length > 0) {
        zones = nextZones;
      }
    };

    measure();

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(container);
    if (badgeRef.current) resizeObserver.observe(badgeRef.current);
    if (titleRef.current) resizeObserver.observe(titleRef.current);

    const TOTAL_PARTICLES = 52;
    const FLAME_COUNT = 38;
    const particles: FireParticle[] = [];
    for (let i = 0; i < TOTAL_PARTICLES; i++) {
      const p = spawnParticle(zones, i >= FLAME_COUNT);
      p.life = Math.random() * p.maxLife;
      particles.push(p);
    }

    let rafId = 0;
    let lastDrawAt = 0;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (!width || document.hidden || now - lastDrawAt < FRAME_INTERVAL_MS) return;
      lastDrawAt = now;

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          particles[i] = spawnParticle(zones, p.ember);
          continue;
        }

        const t = p.life / p.maxLife;
        p.x += p.vx + Math.sin(t * 6.2 + p.seed) * 0.18;
        p.y += p.vy;

        const envelope = Math.sin(t * Math.PI);
        if (p.ember) {
          const r = p.radius * (1 - t * 0.45);
          ctx.globalAlpha = envelope * 0.92;
          ctx.drawImage(emberSprite, p.x - r, p.y - r, r * 2, r * 2);
        } else {
          const r = p.radius * (1 - t * 0.48);
          ctx.globalAlpha = envelope * 0.58;
          const sprite = t < 0.4 ? hotFlameSprite : coolFlameSprite;
          ctx.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2);
        }
      }

      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [badgeRef, containerRef, titleRef]);

  return (
    <canvas
      ref={canvasRef}
      className="app-logo-fire-canvas"
      aria-hidden="true"
    />
  );
}

export default function Logo({ style }: LogoProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLImageElement | null>(null);
  const titleRef = useRef<HTMLSpanElement | null>(null);

  return (
    <div
      ref={containerRef}
      className="app-logo app-logo--burning"
      style={{
        position: "fixed",
        left: 36,
        top: 26,
        zIndex: 999,
        alignItems: "center",
        gap: 24,
        pointerEvents: "none",
        ...style,
      }}
    >
      <LogoFireCanvas
        containerRef={containerRef}
        badgeRef={badgeRef}
        titleRef={titleRef}
      />
      <img
        ref={badgeRef}
        src="./image/diyutingchechanglogo.png"
        alt="炼狱停车场 logo"
        style={{
          width: 32,
          height: 32,
          objectFit: "contain",
          display: "block",
          flexShrink: 0,
        }}
      />
      <span
        ref={titleRef}
        style={{
          fontSize: 20,
          fontWeight: 600,
          lineHeight: 1,
          letterSpacing: "0.04em",
          whiteSpace: "nowrap",
          display: "inline-block",
          backgroundImage: HELL_PARKING_GRADIENT,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          WebkitTextFillColor: "transparent",
          color: "transparent",
          // 渐变字 + clip 时 text-shadow 常无效，用 drop-shadow 沿字形投影
          filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.55))",
        }}
      >
        炼狱停车场
      </span>
    </div>
  );
}
