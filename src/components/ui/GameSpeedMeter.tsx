import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { runtimeVehicleState, useInputStore } from "../state";
import { drivingReadout } from "../parking/cockpitState";
import "./GameSpeedMeter.css";

interface GameSpeedMeterProps {
  wheelSpeedRef?: RefObject<number>;
  maxWheelSpeed?: number;
  maxDisplaySpeed?: number;
  style?: CSSProperties;
}

const BAR_COUNT = 20;

// 20 段阶梯高度（%）与金黄 → 暖琥珀 → 炽橙 → 熔岩赤红逐格渐变配色
const BAR_META = Array.from({ length: BAR_COUNT }, (_, idx) => {
  const t = idx / (BAR_COUNT - 1);
  const heightPct = Math.round(46 + t * 54);
  // H: 42°(金黄) -> 24°(暖橙) -> 5°(赤红)
  const hue = Math.round(42 - t * 37);
  const topLight = Math.round(70 - t * 10);
  const botLight = Math.round(54 - t * 8);
  return {
    heightPct,
    barTop: `hsl(${hue} 98% ${topLight}%)`,
    barBot: `hsl(${Math.max(2, hue - 4)} 94% ${botLight}%)`,
    barGlow: `hsla(${hue} 98% 56% / 0.72)`,
  };
});

const SCALE_DOTS = [0, 1, 2, 3, 4, 5, 6];

type GearMode = "P" | "R" | "N" | "D";

export default function GameSpeedMeter({
  wheelSpeedRef,
  maxWheelSpeed = 0.79,
  maxDisplaySpeed = 120,
  style,
}: GameSpeedMeterProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const gearLetterRef = useRef<HTMLSpanElement | null>(null);
  const valueRef = useRef<HTMLSpanElement | null>(null);
  const barRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    let rafId = 0;
    let prevDispSpeed = -1;
    let prevGear: GearMode | "" = "";
    let prevLitCount = -1;

    const tick = () => {
      const signedSpeed =
        wheelSpeedRef?.current ?? runtimeVehicleState.wheelSpeed;
      const absSpeed = Math.abs(signedSpeed);
      const { keys, gear: selectedGear } = useInputStore.getState();

      const { gear, ratio, kmh: dispSpeed } = drivingReadout(
        signedSpeed, keys, maxWheelSpeed, maxDisplaySpeed, selectedGear,
      );
      const litCount =
        absSpeed < 0.006 ? 0 : Math.max(1, Math.ceil(ratio * BAR_COUNT));

      if (dispSpeed !== prevDispSpeed && valueRef.current) {
        prevDispSpeed = dispSpeed;
        valueRef.current.textContent = String(dispSpeed);
      }

      const gearChanged = gear !== prevGear;
      if (gearChanged) {
        prevGear = gear;
        if (rootRef.current) rootRef.current.dataset.gear = gear;
        if (gearLetterRef.current) gearLetterRef.current.textContent = gear;
      }

      if (litCount !== prevLitCount || gearChanged) {
        prevLitCount = litCount;
        for (let i = 0; i < BAR_COUNT; i++) {
          const bar = barRefs.current[i];
          if (!bar) continue;
          const isLit = i < litCount;
          const isPeak = isLit && i === litCount - 1;
          const nextLit = isLit ? "1" : "0";
          const nextPeak = isPeak ? "1" : "0";
          if (bar.dataset.lit !== nextLit) bar.dataset.lit = nextLit;
          if (bar.dataset.peak !== nextPeak) bar.dataset.peak = nextPeak;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [maxDisplaySpeed, maxWheelSpeed, wheelSpeedRef]);

  const halfSpeed = Math.round(maxDisplaySpeed / 2);

  return (
    <div
      ref={rootRef}
      className="game-speed-meter"
      data-gear="P"
      style={style}
      aria-label="车速表"
    >
      {/* 精准裁切与外框同步的透明磨砂玻璃层 */}
      <div className="game-speed-glass-bg" aria-hidden="true" />

      {/* 精密矢量机甲切角外框 + 左右发光侧灯条 + 折角装饰 + 顶/底激光辉光 */}
      <svg
        className="game-speed-frame-svg"
        viewBox="0 0 248 124"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <filter id="gsm-neon-blur" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="gsm-metal-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.52)" />
            <stop offset="35%" stopColor="rgba(255,255,255,0.22)" />
            <stop offset="70%" stopColor="rgba(255,255,255,0.18)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.44)" />
          </linearGradient>
          <linearGradient id="gsm-side-led" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffba66" />
            <stop offset="50%" stopColor="#ff6a24" />
            <stop offset="100%" stopColor="#ff3b2f" />
          </linearGradient>
          <linearGradient id="gsm-bottom-laser" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(255,80,40,0)" />
            <stop offset="28%" stopColor="#ff4636" />
            <stop offset="68%" stopColor="#ff7434" />
            <stop offset="100%" stopColor="rgba(255,120,50,0)" />
          </linearGradient>
          <linearGradient id="gsm-top-laser" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(255,140,60,0)" />
            <stop offset="50%" stopColor="rgba(255,148,70,0.9)" />
            <stop offset="100%" stopColor="rgba(255,140,60,0)" />
          </linearGradient>
        </defs>

        {/* 外框主金属轮廓线 */}
        <path
          d="M 17 5.5 L 88 5.5 L 95 10.5 L 153 10.5 L 160 5.5 L 231 5.5 L 240.5 15 L 240.5 38.5 L 244.5 43.5 L 244.5 80.5 L 240.5 85.5 L 240.5 109 L 231 118.5 L 180 118.5 L 173 113.5 L 75 113.5 L 68 118.5 L 17 118.5 L 7.5 109 L 7.5 85.5 L 3.5 80.5 L 3.5 43.5 L 7.5 38.5 L 7.5 15 Z"
          stroke="url(#gsm-metal-stroke)"
          strokeWidth="1.35"
          strokeLinejoin="miter"
        />

        {/* 内部极细二次金属内线 */}
        <path
          d="M 20 9.5 L 86 9.5 L 93 14.5 L 155 14.5 L 162 9.5 L 228 9.5 L 236.5 18 L 236.5 106 L 228 114.5 L 182 114.5 L 175 109.5 L 73 109.5 L 66 114.5 L 20 114.5 L 11.5 106 L 11.5 18 Z"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="0.8"
        />

        {/* 顶部偏左暖橙微反光 */}
        <path
          className="game-speed-edge-glow"
          d="M 26 5.5 L 86 5.5"
          stroke="url(#gsm-top-laser)"
          strokeWidth="2"
          strokeLinecap="round"
          filter="url(#gsm-neon-blur)"
        />

        {/* 底部中右段赤红/暖橙激光底光 */}
        <path
          className="game-speed-edge-glow"
          d="M 96 113.5 L 173 113.5 L 180 118.5 L 218 118.5"
          stroke="url(#gsm-bottom-laser)"
          strokeWidth="2.2"
          strokeLinecap="round"
          filter="url(#gsm-neon-blur)"
        />

        {/* 左侧发光耳灯条 */}
        <rect
          className="game-speed-edge-glow"
          x="2.2"
          y="45.5"
          width="3.2"
          height="33"
          rx="1.6"
          fill="url(#gsm-side-led)"
          filter="url(#gsm-neon-blur)"
        />

        {/* 右侧发光耳灯条 */}
        <rect
          className="game-speed-edge-glow"
          x="242.6"
          y="45.5"
          width="3.2"
          height="33"
          rx="1.6"
          fill="url(#gsm-side-led)"
          filter="url(#gsm-neon-blur)"
        />

        {/* 左上角琥珀内折角标 */}
        <path
          d="M 12.5 28.5 L 12.5 18.5 L 20 11 L 31.5 11"
          stroke="#ff9e4a"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.92"
        />

        {/* 右下角琥珀内折角标 */}
        <path
          d="M 217.5 112.5 L 228 112.5 L 235.5 105 L 235.5 94.5"
          stroke="#ff9e4a"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.92"
        />
      </svg>

      {/* 前景动态数据层（0 React 重渲染，RAF 直接更新 DOM） */}
      <div className="game-speed-content">
        <div className="game-speed-top">
          <div className="game-speed-gear-col">
            <span className="game-speed-gear-title">GEAR</span>
            <div className="game-speed-gear-box-wrap">
              <div className="game-speed-gear-box">
                <span ref={gearLetterRef} className="game-speed-gear-letter">
                  P
                </span>
              </div>
            </div>
            <div className="game-speed-gear-strip" aria-hidden="true">
              <span data-g="P">P</span>
              <i>·</i>
              <span data-g="R">R</span>
              <i>·</i>
              <span data-g="N">N</span>
              <i>·</i>
              <span data-g="D">D</span>
            </div>
          </div>

          <div className="game-speed-readout">
            <span ref={valueRef} className="game-speed-value">
              0
            </span>
            <span className="game-speed-unit">KM/H</span>
          </div>
        </div>

        <div className="game-speed-bottom">
          <div className="game-speed-bars" aria-hidden="true">
            {BAR_META.map((bar, idx) => (
              <div
                key={idx}
                ref={(el) => {
                  barRefs.current[idx] = el;
                }}
                className="game-speed-bar"
                data-lit="0"
                data-peak="0"
                style={
                  {
                    height: `${bar.heightPct}%`,
                    "--bar-top": bar.barTop,
                    "--bar-bot": bar.barBot,
                    "--bar-glow": bar.barGlow,
                  } as CSSProperties
                }
              />
            ))}
          </div>

          <div className="game-speed-scale" aria-hidden="true">
            <span>0</span>
            <div className="game-speed-scale-dots">
              {SCALE_DOTS.map((dot) => (
                <i key={`l-${dot}`} />
              ))}
            </div>
            <span>{halfSpeed}</span>
            <div className="game-speed-scale-dots">
              {SCALE_DOTS.map((dot) => (
                <i key={`r-${dot}`} />
              ))}
            </div>
            <span>{maxDisplaySpeed}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
