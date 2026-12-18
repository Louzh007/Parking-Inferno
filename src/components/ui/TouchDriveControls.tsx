import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { soundEvent } from "../../audio/events";
import { STEERING_LOCK_DEG } from "../steeringWheel";
import {
  runtimeVehicleState,
  useInputStore,
  type TouchGear,
} from "../state";

interface TouchDriveControlsProps {
  enableSpaceJump: boolean;
  onPedalChange: (source: number | string, action?: "gas" | "brake" | "space") => void;
  gasPressed: boolean;
  brakePressed: boolean;
  spacePressed: boolean;
  onGearChange: (nextGear: TouchGear) => void;
}

function normalizeAngleDelta(deltaRad: number) {
  let d = deltaRad;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** 半透明轻写实可旋转方向盘（与车内 3D 方向盘 ±120° 1:1 同步） */
function TouchSteeringWheel() {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const rotorRef = useRef<SVGGElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const centerRef = useRef({ x: 0, y: 0 });
  const lastAngleRef = useRef(0);
  const lastXRef = useRef(0);
  const targetDegRef = useRef(0);
  const [dragging, setDragging] = useState(false);

  // 每帧直接写入 SVG transform，零 React 重渲染；车内视角直接读取 3D 方向盘实时转角保持 1:1 同步
  useEffect(() => {
    let rafId = 0;
    let prevRenderedDeg = Number.NaN;

    const tick = () => {
      const deg = runtimeVehicleState.steerVisualDeg;
      if (
        rotorRef.current &&
        (Number.isNaN(prevRenderedDeg) || Math.abs(deg - prevRenderedDeg) > 0.05)
      ) {
        prevRenderedDeg = deg;
        rotorRef.current.setAttribute("transform", `rotate(${deg.toFixed(1)} 90 90)`);
        wheelRef.current?.setAttribute("aria-valuenow", String(Math.round(deg)));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      runtimeVehicleState.steerInput = null;
    };
  }, []);

  const releaseWheel = useCallback(() => {
    if (pointerIdRef.current === null) return;
    pointerIdRef.current = null;
    runtimeVehicleState.steerInput = null;
    setDragging(false);
  }, []);

  useEffect(() => {
    window.addEventListener("blur", releaseWheel);
    window.addEventListener("pagehide", releaseWheel);
    document.addEventListener("visibilitychange", releaseWheel);
    return () => {
      window.removeEventListener("blur", releaseWheel);
      window.removeEventListener("pagehide", releaseWheel);
      document.removeEventListener("visibilitychange", releaseWheel);
    };
  }, [releaseWheel]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || pointerIdRef.current !== null) return;
    event.preventDefault();
    const el = wheelRef.current;
    if (!el) return;
    el.setPointerCapture(event.pointerId);
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    centerRef.current = { x: cx, y: cy };
    pointerIdRef.current = event.pointerId;
    lastAngleRef.current = Math.atan2(event.clientY - cy, event.clientX - cx);
    lastXRef.current = event.clientX;
    targetDegRef.current = Math.max(
      -STEERING_LOCK_DEG,
      Math.min(STEERING_LOCK_DEG, runtimeVehicleState.steerVisualDeg),
    );
    runtimeVehicleState.steerInput = -targetDegRef.current / STEERING_LOCK_DEG;
    setDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    const { x: cx, y: cy } = centerRef.current;
    const dx = event.clientX - cx;
    const dy = event.clientY - cy;
    const dist = Math.hypot(dx, dy);

    let deltaDeg = 0;
    if (dist >= 14) {
      const nextAngle = Math.atan2(dy, dx);
      deltaDeg = (normalizeAngleDelta(nextAngle - lastAngleRef.current) * 180) / Math.PI;
      lastAngleRef.current = nextAngle;
    } else {
      // 手指滑过圆心附近时降级为横向拖动，避免 atan2 奇点跳变
      deltaDeg = (event.clientX - lastXRef.current) * 1.15;
    }
    lastXRef.current = event.clientX;

    const clamped = Math.max(
      -STEERING_LOCK_DEG,
      Math.min(STEERING_LOCK_DEG, targetDegRef.current + deltaDeg),
    );
    targetDegRef.current = clamped;
    // CSS 顺时针(+deg) = 右转；GameCar 正值 = 左转，负值 = 右转
    runtimeVehicleState.steerInput = -clamped / STEERING_LOCK_DEG;
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current === event.pointerId) releaseWheel();
  };

  return (
    <div
      ref={wheelRef}
      className={`touch-wheel ${dragging ? "touch-wheel--active" : ""}`}
      role="slider"
      aria-label="方向盘"
      aria-valuemin={-STEERING_LOCK_DEG}
      aria-valuemax={STEERING_LOCK_DEG}
      tabIndex={-1}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg
        className="touch-wheel-svg"
        viewBox="0 0 180 180"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          {/* 轻写实半透明真皮轮圈渐变 */}
          <linearGradient id="tw-leather" x1="15%" y1="5%" x2="85%" y2="95%">
            <stop offset="0%" stopColor="rgba(76, 84, 96, 0.72)" />
            <stop offset="32%" stopColor="rgba(34, 38, 46, 0.76)" />
            <stop offset="72%" stopColor="rgba(18, 21, 27, 0.80)" />
            <stop offset="100%" stopColor="rgba(56, 63, 74, 0.70)" />
          </linearGradient>
          {/* 拉丝金属辐条渐变 */}
          <linearGradient id="tw-metal" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(220, 230, 242, 0.56)" />
            <stop offset="45%" stopColor="rgba(116, 126, 142, 0.52)" />
            <stop offset="100%" stopColor="rgba(42, 48, 58, 0.68)" />
          </linearGradient>
          {/* 中心气囊盖半透明磨砂渐变 */}
          <radialGradient id="tw-hub" cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="rgba(72, 80, 94, 0.74)" />
            <stop offset="55%" stopColor="rgba(28, 32, 40, 0.78)" />
            <stop offset="100%" stopColor="rgba(14, 16, 22, 0.84)" />
          </radialGradient>
          {/* 12 点回正标琥珀橙渐变 */}
          <linearGradient id="tw-marker" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffc56e" />
            <stop offset="100%" stopColor="#ff6b26" />
          </linearGradient>
        </defs>

        {/* 外圈固定回正刻度标（不随方向盘旋转） */}
        <path
          d="M 21 51 A 79 79 0 0 1 159 51"
          stroke="rgba(255, 255, 255, 0.14)"
          strokeWidth="1.5"
          strokeDasharray="3 5"
          strokeLinecap="round"
        />
        <polygon
          points="90,8 86.2,2.5 93.8,2.5"
          fill={dragging ? "#ff9d47" : "rgba(255, 255, 255, 0.48)"}
        />

        {/* 可旋转方向盘主体（绕圆心 90, 90 旋转） */}
        <g ref={rotorRef} className="touch-wheel-rotor">
          {/* 运动三辐拉丝金属骨架（保留大面积镂空透出 3D 场景） */}
          {/* 左右横辐 */}
          <path
            d="M 24 81 L 68 83 L 68 99 L 25 103 C 23 95 23 88 24 81 Z"
            fill="url(#tw-metal)"
            stroke="rgba(255, 255, 255, 0.24)"
            strokeWidth="0.9"
          />
          <path
            d="M 156 81 L 112 83 L 112 99 L 155 103 C 157 95 157 88 156 81 Z"
            fill="url(#tw-metal)"
            stroke="rgba(255, 255, 255, 0.24)"
            strokeWidth="0.9"
          />
          {/* 左右多功能滚轮按键质感点缀 */}
          <rect
            x="38"
            y="86.5"
            width="16"
            height="10"
            rx="3.5"
            fill="rgba(12, 15, 20, 0.66)"
            stroke="rgba(255, 255, 255, 0.18)"
            strokeWidth="0.8"
          />
          <line x1="43" y1="89.5" x2="43" y2="93.5" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="49" y1="91.5" x2="51.5" y2="91.5" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" strokeLinecap="round" />
          <rect
            x="126"
            y="86.5"
            width="16"
            height="10"
            rx="3.5"
            fill="rgba(12, 15, 20, 0.66)"
            stroke="rgba(255, 255, 255, 0.18)"
            strokeWidth="0.8"
          />
          <line x1="137" y1="89.5" x2="137" y2="93.5" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="128.5" y1="91.5" x2="131" y2="91.5" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" strokeLinecap="round" />

          {/* 6 点钟双叉镂空金属下辐 */}
          <path
            d="M 76 111 L 83 156 L 97 156 L 104 111 Z"
            fill="url(#tw-metal)"
            stroke="rgba(255, 255, 255, 0.22)"
            strokeWidth="0.9"
          />
          <path
            d="M 85 117 L 87.5 147 L 92.5 147 L 95 117 Z"
            fill="rgba(10, 13, 18, 0.42)"
            stroke="rgba(255, 255, 255, 0.16)"
            strokeWidth="0.7"
          />

          {/* 轮圈外侧主体真皮环 */}
          <circle
            cx="90"
            cy="90"
            r="68"
            stroke="url(#tw-leather)"
            strokeWidth="17.5"
          />
          {/* 轮圈外沿镜面高光与内沿暗倒角，建立轻写实立体厚度 */}
          <circle
            cx="90"
            cy="90"
            r="76.5"
            stroke="rgba(255, 255, 255, 0.28)"
            strokeWidth="1.2"
          />
          <circle
            cx="90"
            cy="90"
            r="59.5"
            stroke="rgba(0, 0, 0, 0.45)"
            strokeWidth="1.3"
          />
          <circle
            cx="90"
            cy="90"
            r="60.8"
            stroke="rgba(255, 255, 255, 0.12)"
            strokeWidth="0.8"
          />

          {/* 3 点与 9 点打孔防滑抓握区纹理 */}
          <path
            d="M 24.8 71 A 68 68 0 0 0 24.8 109"
            stroke="rgba(12, 15, 20, 0.52)"
            strokeWidth="12"
            strokeDasharray="1.8 3.2"
            strokeLinecap="round"
          />
          <path
            d="M 155.2 71 A 68 68 0 0 1 155.2 109"
            stroke="rgba(12, 15, 20, 0.52)"
            strokeWidth="12"
            strokeDasharray="1.8 3.2"
            strokeLinecap="round"
          />

          {/* 12 点钟赛车回正橘色指示环 */}
          <rect
            x="86.5"
            y="13.2"
            width="7"
            height="17.2"
            rx="2.5"
            fill="url(#tw-marker)"
            stroke="rgba(255, 232, 196, 0.75)"
            strokeWidth="0.7"
          />

          {/* 中心半透明气囊盖与金属饰圈 */}
          <circle
            cx="90"
            cy="92"
            r="24.5"
            fill="url(#tw-hub)"
            stroke="rgba(255, 255, 255, 0.3)"
            strokeWidth="1.3"
          />
          <circle
            cx="90"
            cy="92"
            r="20"
            stroke="rgba(255, 255, 255, 0.12)"
            strokeWidth="0.8"
          />
          {/* 简洁性能徽标横条 */}
          <rect
            x="79"
            y="90.3"
            width="22"
            height="3.4"
            rx="1.7"
            fill="rgba(235, 242, 252, 0.58)"
          />
        </g>
      </svg>
    </div>
  );
}

/** 右下角半透明轻写实机械挂档档把（D 前进 / R 倒车，支持点击切换与上下推拉） */
function TouchGearShifter({
  gear,
  onShift,
}: {
  gear: TouchGear;
  onShift: (next: TouchGear) => void;
}) {
  const shifterRef = useRef<HTMLDivElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const swipedRef = useRef(false);

  const commitGear = (next: TouchGear) => {
    if (next === gear) return;
    soundEvent({ type: "console" });
    onShift(next);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerIdRef.current = event.pointerId;
    dragStartYRef.current = event.clientY;
    swipedRef.current = false;
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== event.pointerId || dragStartYRef.current === null) return;
    const dy = event.clientY - dragStartYRef.current;
    if (dy < -14) {
      swipedRef.current = true;
      commitGear("D");
    } else if (dy > 14) {
      swipedRef.current = true;
      commitGear("R");
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;
    pointerIdRef.current = null;
    dragStartYRef.current = null;
    if (!swipedRef.current && shifterRef.current) {
      const rect = shifterRef.current.getBoundingClientRect();
      const relY = event.clientY - rect.top;
      // 点上半区挂 D，点下半区挂 R；若点在当前已挂档位上则便捷切换另一档
      const target: TouchGear = relY < rect.height / 2 ? "D" : "R";
      commitGear(target === gear ? (gear === "D" ? "R" : "D") : target);
    }
  };

  const handleCancel = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current === event.pointerId) {
      pointerIdRef.current = null;
      dragStartYRef.current = null;
    }
  };

  return (
    <div
      ref={shifterRef}
      className={`touch-shifter touch-shifter--${gear.toLowerCase()}`}
      data-gear={gear}
      role="switch"
      aria-checked={gear === "R"}
      aria-label={`挂档档把，当前 ${gear === "D" ? "D 前进档" : "R 倒车档"}，点击或上下滑动切档`}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handleCancel}
      onLostPointerCapture={handleCancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className={`touch-shifter-label ${gear === "D" ? "is-active" : ""}`}>D</span>
      <span className="touch-shifter-slot" aria-hidden="true">
        <span className="touch-shifter-knob">
          <span className="touch-shifter-knob-grip" />
        </span>
      </span>
      <span className={`touch-shifter-label ${gear === "R" ? "is-active" : ""}`}>R</span>
    </div>
  );
}

export function TouchDriveControls({
  enableSpaceJump,
  onPedalChange,
  gasPressed,
  brakePressed,
  spacePressed,
  onGearChange,
}: TouchDriveControlsProps) {
  const gear = useInputStore((state) => state.gear) ?? "D";

  const bindPedal = (action: "gas" | "brake" | "space", label: string) => ({
    "aria-label": label,
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      onPedalChange(event.pointerId, action);
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      onPedalChange(event.pointerId);
    },
    onPointerCancel(event: PointerEvent<HTMLButtonElement>) {
      onPedalChange(event.pointerId);
    },
    onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
      onPedalChange(event.pointerId);
    },
    onContextMenu(event: React.MouseEvent) {
      event.preventDefault();
    },
  });

  return (
    <div className="touch-drive touch-drive--realistic" role="group" aria-label="驾驶操作">
      {/* 左下：跳跃（如关卡启用）+ 半透明轻写实方向盘 */}
      <div className="touch-left-cluster">
        {enableSpaceJump && (
          <button
            type="button"
            className="touch-jump-btn"
            data-action="space"
            aria-pressed={spacePressed}
            {...bindPedal("space", "跳跃")}
          >
            跳跃
          </button>
        )}
        <TouchSteeringWheel />
      </div>

      {/* 右下：D/R 挂档档把 + 轻写实刹车与油门踏板 */}
      <div className="touch-right-cluster" data-gear={gear}>
        <TouchGearShifter gear={gear} onShift={onGearChange} />

        <div className="touch-pedals">
          {/* 刹车踏板：宽厚防滑横向橡胶纹 */}
          <button
            type="button"
            className="touch-pedal touch-pedal--brake"
            data-action="brake"
            aria-pressed={brakePressed}
            {...bindPedal("brake", "刹车")}
          >
            <svg className="touch-pedal-svg" viewBox="0 0 68 78" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="tp-brake-face" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="rgba(68, 74, 86, 0.62)" />
                  <stop offset="100%" stopColor="rgba(22, 25, 32, 0.78)" />
                </linearGradient>
              </defs>
              {/* 踏板连杆顶部微露 */}
              <rect x="27" y="2" width="14" height="10" rx="2" fill="rgba(160, 172, 188, 0.34)" />
              {/* 刹车踏板主体 */}
              <rect
                x="5"
                y="10"
                width="58"
                height="63"
                rx="11"
                fill="url(#tp-brake-face)"
                stroke="rgba(255, 255, 255, 0.34)"
                strokeWidth="1.4"
              />
              {/* 顶部红色警示饰条 */}
              <rect x="16" y="14.5" width="36" height="2.4" rx="1.2" fill="rgba(255, 92, 92, 0.72)" />
              {/* 横向防滑橡胶筋条 */}
              {[24, 34, 44, 54].map((y) => (
                <rect
                  key={y}
                  x="13"
                  y={y}
                  width="42"
                  height="5.2"
                  rx="2.6"
                  fill="rgba(10, 12, 16, 0.56)"
                  stroke="rgba(255, 255, 255, 0.16)"
                  strokeWidth="0.7"
                />
              ))}
            </svg>
            <span className="touch-pedal-caption">刹车</span>
          </button>

          {/* 油门踏板：修长风琴式拉丝金属运动踏板 */}
          <button
            type="button"
            className="touch-pedal touch-pedal--gas"
            data-action="gas"
            aria-pressed={gasPressed}
            {...bindPedal("gas", gear === "R" ? "油门（倒车）" : "油门（前进）")}
          >
            <svg className="touch-pedal-svg" viewBox="0 0 60 98" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="tp-gas-face" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="rgba(165, 178, 196, 0.44)" />
                  <stop offset="48%" stopColor="rgba(54, 62, 74, 0.68)" />
                  <stop offset="100%" stopColor="rgba(24, 28, 36, 0.80)" />
                </linearGradient>
              </defs>
              {/* 修长风琴式斜切顶踏板主体 */}
              <path
                d="M 12 6 C 12 3.5 14.5 2 18 2 L 45 2 C 49.5 2 52 5 52 9.5 L 54 88 C 54 92.5 50.5 96 46 96 L 14 96 C 9.5 96 6 92.5 6 88 L 9 12 C 9.2 8.5 10.2 6.8 12 6 Z"
                fill="url(#tp-gas-face)"
                stroke="rgba(255, 255, 255, 0.36)"
                strokeWidth="1.4"
              />
              {/* 顶部拉丝能量饰条 */}
              <rect x="17" y="7.5" width="26" height="2.4" rx="1.2" fill="rgba(255, 174, 86, 0.82)" />
              {/* 纵向防滑镂空金属防滑槽 */}
              {[18, 28, 38].map((x) => (
                <rect
                  key={x}
                  x={x}
                  y="18"
                  width="5"
                  height="52"
                  rx="2.5"
                  fill="rgba(10, 12, 16, 0.52)"
                  stroke="rgba(255, 255, 255, 0.18)"
                  strokeWidth="0.7"
                />
              ))}
              {/* 底部防滑圆钉 */}
              <circle cx="20" cy="80" r="2.2" fill="rgba(255,255,255,0.28)" />
              <circle cx="30" cy="80" r="2.2" fill="rgba(255,255,255,0.28)" />
              <circle cx="40" cy="80" r="2.2" fill="rgba(255,255,255,0.28)" />
            </svg>
            <span className="touch-pedal-caption">油门</span>
          </button>
        </div>
      </div>
    </div>
  );
}
