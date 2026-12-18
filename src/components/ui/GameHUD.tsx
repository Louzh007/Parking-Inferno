import React from "react";
import "./GameHUD.css";
import { computeWinScoreLabel } from "../../config/gameScoring";
import { useGameTimerStore } from "../state";
import {
  countLevelStars,
  EMPTY_STAR_RECORD,
  type LevelProgressMap,
  type LevelStarFlags,
  type WinStarSummary,
} from "../../config/levelProgress";

const BASE_IMG = `${import.meta.env.BASE_URL}image/`;
const POPUP_IMG = `${BASE_IMG}result_popup/`;

function formatMmSs(totalSec: number) {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

interface GameHUDProps {
  wallet: number;
  collisionCount: number;
  maxCollisions?: number;
  difficultyStars: 1 | 2 | 3 | 4;
  winText: string;
  loseText: string;
  loseCause?: string;
  winSubText: string;
  loseSubText: string;
  /** 本关倒计时上限（秒），用于胜利结算「消耗时间」 */
  timeLimitSec: number;
  remainingTime?: number;
  currentLevelIndex: number;
  maxUnlockedLevelIndex: number;
  currentLevel: number;
  totalLevels: number;
  gameResult: "win" | "lose" | null;
  onRetry: () => void;
  onNextLevel: () => void;
  onExit: () => void;
  /** 选择指定关卡（0-based） */
  onSelectLevel: (levelIndex: number) => void;
  isLastLevel: boolean;
  isCustomLevel?: boolean;
  hasBonusStar?: boolean;
  bonusStarCollected?: boolean;
  winStarSummary?: WinStarSummary | null;
  levelProgress?: LevelProgressMap;
  levelIds?: number[];
}

// =================================================================
// --- 结算弹窗：纯前端机甲切角 SVG + 网格毛玻璃 + 复用图标霓虹着色 ---
// =================================================================

/** 四角机甲发光护角装甲条（等距 45° 斜切，镜像复用于四个角，零拉伸失真） */
function ResultCornerBracket({
  position,
  isWin,
}: {
  position: "tl" | "tr" | "bl" | "br";
  isWin: boolean;
}) {
  const glowId = `gr-corner-glow-${position}`;
  const gradId = `gr-corner-grad-${position}`;
  const stopStart = isWin ? "#8affd4" : "#ffab82";
  const stopMid = isWin ? "#2ee89f" : "#ff5a2a";
  const stopEnd = isWin ? "#14be7e" : "#e63619";
  const armorPath =
    "M 94 10 L 87 3 L 25.1 3 L 3 25.1 L 3 87 L 10 94 L 10 88.5 L 6.8 85.3 L 6.8 26.7 L 26.7 6.8 L 85.3 6.8 L 88.5 10 Z";

  return (
    <svg
      className={`game-result-corner game-result-corner--${position}`}
      viewBox="0 0 112 112"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <filter id={glowId} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="3.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={stopStart} />
          <stop offset="45%" stopColor={stopMid} />
          <stop offset="100%" stopColor={stopEnd} />
        </linearGradient>
      </defs>
      <path
        d={armorPath}
        fill={`url(#${gradId})`}
        opacity="0.48"
        filter={`url(#${glowId})`}
      />
      <path
        d={armorPath}
        fill={`url(#${gradId})`}
        stroke={stopStart}
        strokeOpacity="0.65"
        strokeWidth="0.6"
      />
    </svg>
  );
}

/** 顶部 3D 棱面立体金星（未点亮时为清晰空心描边星） */
function GoldStar3D({ lit }: { lit: boolean }) {
  if (!lit) {
    return (
      <svg
        className="game-result-hero-star game-result-hero-star--hollow"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
      >
        <polygon
          points="18,2.8 22,12.5 32.46,13.3 24.47,20.1 26.93,30.3 18,24.8 9.07,30.3 11.53,20.1 3.54,13.3 14,12.5"
          fill="rgba(255, 255, 255, 0.03)"
          stroke="rgba(255, 255, 255, 0.38)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      className="game-result-hero-star game-result-hero-star--lit"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      {/* 10 个中心辐射三角棱面，营造真实 3D 金属立体折光 */}
      <polygon points="18,18 14,12.5 18,2.8" fill="#fff7b8" />
      <polygon points="18,18 18,2.8 22,12.5" fill="#ffd848" />
      <polygon points="18,18 22,12.5 32.46,13.3" fill="#ffe97d" />
      <polygon points="18,18 32.46,13.3 24.47,20.1" fill="#f3a812" />
      <polygon points="18,18 24.47,20.1 26.93,30.3" fill="#f8bf29" />
      <polygon points="18,18 26.93,30.3 18,24.8" fill="#cd7606" />
      <polygon points="18,18 18,24.8 9.07,30.3" fill="#e19c12" />
      <polygon points="18,18 9.07,30.3 11.53,20.1" fill="#d98509" />
      <polygon points="18,18 11.53,20.1 3.54,13.3" fill="#f6b51d" />
      <polygon points="18,18 3.54,13.3 14,12.5" fill="#fff099" />
      <polygon
        points="18,2.8 22,12.5 32.46,13.3 24.47,20.1 26.93,30.3 18,24.8 9.07,30.3 11.53,20.1 3.54,13.3 14,12.5"
        stroke="rgba(255, 249, 206, 0.72)"
        strokeWidth="0.65"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 只显示本局达成的目标数。无吉星的地图使用双星徽章。 */
function WinScoreEmblem({ filledStars, total }: { filledStars: number; total: number }) {
  const starPath =
    "M0,-5.2 L1.45,-1.65 L5.25,-1.3 L2.35,1.2 L3.22,4.95 L0,2.95 L-3.22,4.95 L-2.35,1.2 L-5.25,-1.3 L-1.45,-1.65 Z";
  const slots = total === 2 ? [
    { x: 13, y: 15, scale: 1.18, lit: filledStars >= 1 },
    { x: 29, y: 15, scale: 1.18, lit: filledStars >= 2 },
  ] : [
    { x: 9.5, y: 18, scale: 0.96, lit: filledStars >= 2 },
    { x: 21, y: 12.2, scale: 1.3, lit: filledStars >= 1 },
    { x: 32.5, y: 18, scale: 0.96, lit: filledStars >= 3 },
  ];
  return (
    <div className="game-result-svg-badge game-result-run-stars" role="img" aria-label={`本局获得 ${filledStars} 颗星（共 ${total} 颗）`}>
      <svg width="42" height="34" viewBox="0 0 42 34" fill="none">
        {slots.map((slot, idx) => (
          <path
            key={idx}
            d={starPath}
            transform={`translate(${slot.x} ${slot.y}) scale(${slot.scale})`}
            fill={slot.lit ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={slot.lit ? "0.4" : "1.1"}
            strokeLinejoin="round"
            opacity={slot.lit ? 0.96 : 0.36}
          />
        ))}
        <path
          d="M 8 28.5 H 34"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.35"
        />
      </svg>
    </div>
  );
}

/** 选关卡片内的 13px 实心金星 / 空心星 */
function MiniLevelStar({
  filled,
  dimmed,
}: {
  filled: boolean;
  dimmed: boolean;
}) {
  return (
    <svg
      className={`game-result-mini-star ${
        filled ? "game-result-mini-star--filled" : ""
      }`}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <polygon
        points="8,1.4 9.85,5.65 14.45,6.05 10.95,9.05 12,13.55 8,11.15 4,13.55 5.05,9.05 1.55,6.05 6.15,5.65"
        fill={filled ? "#ffd54a" : "none"}
        stroke={
          filled
            ? "#fff1ad"
            : dimmed
              ? "rgba(255, 255, 255, 0.16)"
              : "rgba(255, 255, 255, 0.44)"
        }
        strokeWidth={filled ? "0.7" : "1.35"}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 失败卡片右下角「失败原因 / CAUSE」时钟告警徽章 */
function LoseCauseEmblem({ isBankrupt }: { isBankrupt: boolean }) {
  return (
    <div className="game-result-svg-badge" aria-hidden="true">
      {isBankrupt ? (
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
          <path
            d="M5 9.5C5 7.84 6.34 6.5 8 6.5H23C24.1 6.5 25 7.4 25 8.5V11.5H19.5C17.57 11.5 16 13.07 16 15C16 16.93 17.57 18.5 19.5 18.5H25V21.5C25 23.16 23.66 24.5 22 24.5H8C6.34 24.5 5 23.16 5 21.5V9.5Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <circle cx="19.8" cy="15" r="1.4" fill="currentColor" />
          <path
            d="M24.5 18.5L29.5 27.2H19.5L24.5 18.5Z"
            fill="#1b181b"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M24.5 22V24.3M24.5 25.8H24.52"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
          <path
            d="M22.8 18.2A9.8 9.8 0 1 0 14.5 24.7"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M14.5 9.8V15.2L17.8 17.2"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24.2 17.8L29.6 27H18.8L24.2 17.8Z"
            fill="currentColor"
          />
          <path
            d="M24.2 21.2V23.6"
            stroke="#1b1618"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <circle cx="24.2" cy="25.3" r="0.95" fill="#1b1618" />
        </svg>
      )}
    </div>
  );
}

/** 纯前端机甲切角按钮（替代旧版拉伸 PNG 按钮切图） */
function MechaActionButton({
  variant,
  active = false,
  accentWin = true,
  onClick,
  children,
}: {
  variant: "secondary" | "primary-win" | "primary-lose";
  active?: boolean;
  accentWin?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const uid = React.useId().replace(/:/g, "");
  const fillId = `gr-btn-fill-${uid}`;
  const strokeId = `gr-btn-stroke-${uid}`;

  const shapePath =
    "M 12.5 1.25 L 207.5 1.25 L 218.75 12.5 L 218.75 39.5 L 211.5 46.75 L 8.5 46.75 L 1.25 39.5 L 1.25 12.5 Z";

  const activeStroke = accentWin
    ? "rgba(82, 245, 178, 0.78)"
    : "rgba(255, 118, 76, 0.78)";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`game-result-btn ${
        variant === "primary-win"
          ? "game-result-btn--primary-win"
          : variant === "primary-lose"
            ? "game-result-btn--primary-lose"
            : ""
      }`}
    >
      <svg
        className="game-result-btn-bg"
        viewBox="0 0 220 48"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          {variant === "secondary" && (
            <>
              <linearGradient id={fillId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="rgba(66, 78, 86, 0.38)" />
                <stop offset="100%" stopColor="rgba(26, 33, 40, 0.52)" />
              </linearGradient>
              <linearGradient id={strokeId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop
                  offset="0%"
                  stopColor={active ? activeStroke : "rgba(255,255,255,0.34)"}
                />
                <stop
                  offset="100%"
                  stopColor={active ? activeStroke : "rgba(255,255,255,0.14)"}
                />
              </linearGradient>
            </>
          )}
          {variant === "primary-win" && (
            <>
              <linearGradient id={fillId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0f9f6e" />
                <stop offset="50%" stopColor="#1fd092" />
                <stop offset="100%" stopColor="#0e9969" />
              </linearGradient>
              <linearGradient id={strokeId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#9effdd" />
                <stop offset="100%" stopColor="#26d695" />
              </linearGradient>
            </>
          )}
          {variant === "primary-lose" && (
            <>
              <linearGradient id={fillId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#dd3d12" />
                <stop offset="50%" stopColor="#fb5926" />
                <stop offset="100%" stopColor="#d92919" />
              </linearGradient>
              <linearGradient id={strokeId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ffbfa3" />
                <stop offset="100%" stopColor="#ff4f24" />
              </linearGradient>
            </>
          )}
        </defs>

        <path
          d={shapePath}
          fill={`url(#${fillId})`}
          stroke={`url(#${strokeId})`}
          strokeWidth="1.4"
        />

        {/* 斜向流光高光切面 */}
        <polygon
          points="78,2 132,2 106,46 52,46"
          fill={
            variant === "secondary"
              ? "rgba(255, 255, 255, 0.045)"
              : "rgba(255, 255, 255, 0.12)"
          }
        />

        {/* 顶部精细内高光边 */}
        <path
          d="M 15 3.4 L 205 3.4"
          stroke={
            variant === "secondary"
              ? "rgba(255, 255, 255, 0.15)"
              : "rgba(255, 255, 255, 0.42)"
          }
          strokeWidth="0.9"
          strokeLinecap="round"
        />
      </svg>
      <span className="game-result-btn-content">{children}</span>
    </button>
  );
}

const GameResultUI = ({
  result,
  collisionCount,
  wallet,
  winText,
  loseText,
  loseCause,
  winSubText,
  loseSubText,
  timeLimitSec,
  remainingTime,
  totalLevels,
  currentLevelIndex,
  maxUnlockedLevelIndex,
  onRetry,
  onNextLevel,
  onExit,
  onSelectLevel,
  isLastLevel,
  isCustomLevel = false,
  hasBonusStar,
  bonusStarCollected = false,
  winStarSummary,
  levelProgress,
  levelIds,
}: {
  result: "win" | "lose";
  collisionCount: number;
  wallet: number;
  winText: string;
  loseText: string;
  loseCause?: string;
  winSubText: string;
  loseSubText: string;
  timeLimitSec: number;
  remainingTime: number;
  totalLevels: number;
  currentLevelIndex: number;
  maxUnlockedLevelIndex: number;
  onRetry: () => void;
  onNextLevel: () => void;
  onExit: () => void;
  onSelectLevel: (levelIndex: number) => void;
  isLastLevel: boolean;
  isCustomLevel?: boolean;
  hasBonusStar: boolean;
  bonusStarCollected?: boolean;
  winStarSummary?: WinStarSummary | null;
  levelProgress?: LevelProgressMap;
  levelIds?: number[];
}) => {
  const isWin = result === "win";
  const [showLevelPicker, setShowLevelPicker] = React.useState(false);

  const elapsedSec = Math.max(0, timeLimitSec - remainingTime);
  const fallbackFlags: LevelStarFlags = {
    noHit: collisionCount === 0,
    bonusStar: hasBonusStar && bonusStarCollected,
    cockpit: false,
  };
  const mergedStars = winStarSummary?.merged ?? {
    passed: isWin,
    ...fallbackFlags,
  };
  const achievedThisRun = winStarSummary?.achievedThisRun ?? fallbackFlags;
  const newlyLit = winStarSummary?.newlyLit ?? EMPTY_STAR_RECORD;
  const runStars = countLevelStars(achievedThisRun);
  const winScoreLabel = computeWinScoreLabel(collisionCount, achievedThisRun);

  const starGoals = [
    {
      key: "noHit",
      label: "无损入库",
      lit: mergedStars.noHit,
      isNew: newlyLit.noHit,
    },
    {
      key: "bonusStar",
      label: "收集吉星",
      lit: mergedStars.bonusStar,
      isNew: newlyLit.bonusStar,
    },
    {
      key: "cockpit",
      label: "车内视角",
      lit: mergedStars.cockpit,
      isNew: newlyLit.cockpit,
    },
  ].filter(goal => hasBonusStar || goal.key !== "bonusStar");
  const litGoals = starGoals.filter(goal => goal.lit).length;

  const isTimeoutLose = !isWin && remainingTime <= 0;
  const isBankruptLose = !isWin && !isTimeoutLose && wallet <= 0;
  const loseCauseText = loseCause ?? (isTimeoutLose
    ? "超时未入库"
    : isBankruptLose
      ? "赔偿金耗尽"
      : loseText.includes("时间")
        ? "超时未入库"
        : "挑战未完成");

  const activeSubText = (isWin ? winSubText : loseSubText).trim();

  return (
    <div
      className={`game-result-overlay ${
        isWin ? "game-result-overlay--win" : "game-result-overlay--lose"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={isWin ? "成功结算" : "失败结算"}
    >
      <div className="game-result-stack">
        <div className="game-result-panel">
          <div className="game-result-glass" aria-hidden="true" />
          <div className="game-result-grid-tex" aria-hidden="true" />
          <div className="game-result-frame-ring" aria-hidden="true" />

          <ResultCornerBracket position="tl" isWin={isWin} />
          <ResultCornerBracket position="tr" isWin={isWin} />
          <ResultCornerBracket position="bl" isWin={isWin} />
          <ResultCornerBracket position="br" isWin={isWin} />

          <div className="game-result-body">
            {isWin && (
              <div className="game-result-achievements">
                <div className="game-result-achievements-label">
                  {isCustomLevel ? "本局成就" : "累计成就"} {litGoals}/{starGoals.length}
                </div>
                <div className="game-result-hero-stars">
                  {starGoals.map((goal) => (
                    <div
                      key={goal.key}
                      className={`game-result-star-goal ${
                        goal.lit ? "game-result-star-goal--lit" : ""
                      }`}
                    >
                      <GoldStar3D lit={goal.lit} />
                      <span className="game-result-star-tag">
                        {goal.label}
                        {!isCustomLevel && goal.isNew && (
                          <em className="game-result-star-new">NEW</em>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <h1 className="game-result-title">{isWin ? winText : loseText}</h1>

            {activeSubText.length > 0 && (
              <div className="game-result-subtitle">
                <span
                  className="game-result-quote game-result-quote--open"
                  aria-hidden="true"
                >
                  『
                </span>
                <span className="game-result-subtitle-text">
                  {activeSubText}
                </span>
                <span
                  className="game-result-quote game-result-quote--close"
                  aria-hidden="true"
                >
                  』
                </span>
              </div>
            )}

            <div className="game-result-grid">
              {isWin ? (
                <>
                  <ResultStatCard
                    labelCn="消耗时间"
                    labelEn="TIME"
                    value={formatMmSs(elapsedSec)}
                    maskIconUrl={`${POPUP_IMG}win_icon_timer.png`}
                  />
                  <ResultStatCard
                    labelCn="碰撞次数"
                    labelEn="COLLISION"
                    value={
                      <>
                        {collisionCount}
                        <span className="game-result-card-unit">次</span>
                      </>
                    }
                    maskIconUrl={`${POPUP_IMG}lose_icon_collision.png`}
                  />
                  <ResultStatCard
                    labelCn="钱包余额"
                    labelEn="WALLET"
                    value={String(wallet)}
                    maskIconUrl={`${POPUP_IMG}win_icon_wallet.png`}
                  />
                  <ResultStatCard
                    labelCn="本局评分"
                    labelEn="SCORE"
                    isTextValue
                    value={winScoreLabel}
                    customIcon={<WinScoreEmblem filledStars={runStars} total={starGoals.length} />}
                  />
                </>
              ) : (
                <>
                  <ResultStatCard
                    labelCn="剩余时间"
                    labelEn="TIME"
                    value={formatMmSs(remainingTime)}
                    maskIconUrl={`${POPUP_IMG}lose_icon_timer.png`}
                    danger={isTimeoutLose}
                  />
                  <ResultStatCard
                    labelCn="碰撞次数"
                    labelEn="COLLISION"
                    value={
                      <>
                        {collisionCount}
                        <span className="game-result-card-unit">次</span>
                      </>
                    }
                    maskIconUrl={`${POPUP_IMG}lose_icon_collision.png`}
                  />
                  <ResultStatCard
                    labelCn="钱包余额"
                    labelEn="WALLET"
                    value={String(wallet)}
                    maskIconUrl={`${POPUP_IMG}lose_icon_wallet.png`}
                    danger={isBankruptLose}
                  />
                  <ResultStatCard
                    labelCn="失败原因"
                    labelEn="CAUSE"
                    isTextValue
                    value={loseCauseText}
                    customIcon={<LoseCauseEmblem isBankrupt={isBankruptLose} />}
                  />
                </>
              )}
            </div>

            <div className="game-result-actions">
              <MechaActionButton
                variant="secondary"
                active={showLevelPicker && !isCustomLevel}
                accentWin={isWin}
                onClick={
                  isCustomLevel
                    ? onExit
                    : () => setShowLevelPicker((prev) => !prev)
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  {[1.5, 6.4, 11.3].map((y) =>
                    [1.5, 6.4, 11.3].map((x) => (
                      <rect
                        key={`${x}-${y}`}
                        x={x}
                        y={y}
                        width="3.2"
                        height="3.2"
                        rx="0.7"
                        opacity="0.88"
                      />
                    )),
                  )}
                </svg>
                <span>{isCustomLevel ? "返回编辑" : "选择关卡"}</span>
              </MechaActionButton>

              <MechaActionButton
                variant={isWin ? "primary-win" : "primary-lose"}
                onClick={isWin ? onNextLevel : onRetry}
              >
                {isWin ? (
                  <span>{isLastLevel ? "重新开始" : "下一关"}</span>
                ) : (
                  <>
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3.8 11.5a8.4 8.4 0 1 0 2.4-5.9L3.5 8.2" />
                      <path d="M3.5 3.6v4.6h4.6" />
                    </svg>
                    <span>再来一次</span>
                  </>
                )}
              </MechaActionButton>
            </div>
          </div>
        </div>

        {showLevelPicker && !isCustomLevel && (
          <LevelPickerRow
            totalLevels={totalLevels}
            currentLevelIndex={currentLevelIndex}
            maxUnlockedLevelIndex={maxUnlockedLevelIndex}
            levelProgress={levelProgress}
            levelIds={levelIds}
            onPickLevel={(levelIndex) => {
              setShowLevelPicker(false);
              onSelectLevel(levelIndex);
            }}
          />
        )}
      </div>
    </div>
  );
};

function LevelPickerRow({
  totalLevels,
  currentLevelIndex,
  maxUnlockedLevelIndex,
  levelProgress,
  levelIds,
  onPickLevel,
}: {
  totalLevels: number;
  currentLevelIndex: number;
  maxUnlockedLevelIndex: number;
  levelProgress?: LevelProgressMap;
  levelIds?: number[];
  onPickLevel: (levelIndex: number) => void;
}) {
  return (
    <div className="game-result-levels" role="group" aria-label="选择关卡">
      <div className="game-result-levels-glass" aria-hidden="true" />
      <div className="game-result-levels-ring" aria-hidden="true" />
      {Array.from({ length: totalLevels }, (_, idx) => {
        const unlocked = idx <= maxUnlockedLevelIndex;
        const isCurrent = idx === currentLevelIndex;
        const levelId = levelIds?.[idx] ?? idx + 1;
        const record = levelProgress?.[levelId];
        const passed = Boolean(record?.passed);
        const stars = countLevelStars(record);
        const isPerfect = passed && stars >= 3;
        return (
          <button
            key={idx}
            type="button"
            disabled={!unlocked}
            aria-label={`关卡-${idx + 1}${isPerfect ? "，完美通关，3颗星" : passed ? `，已通关，${stars}颗星` : unlocked ? "，未通关" : "，未解锁"}`}
            className={`game-result-level-chip ${
              isCurrent ? "game-result-level-chip--current" : ""
            } ${passed ? "game-result-level-chip--passed" : ""} ${
              isPerfect ? "game-result-level-chip--perfect" : ""
            }`}
            onClick={() => {
              if (!unlocked) return;
              onPickLevel(idx);
            }}
          >
            <span className="game-result-level-head">
              <span className="game-result-level-name">关卡-{idx + 1}</span>
              {isPerfect ? (
                <span className="game-result-level-perfect" aria-hidden="true">
                  完美
                </span>
              ) : passed ? (
                <span className="game-result-level-check" aria-hidden="true">
                  <svg viewBox="0 0 14 14" fill="none">
                    <path
                      d="M2.8 7.3L5.7 10.1L11.3 4.2"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              ) : !unlocked ? (
                <span className="game-result-level-lock" aria-hidden="true">
                  <svg viewBox="0 0 14 14" fill="none">
                    <rect
                      x="3.2"
                      y="6.2"
                      width="7.6"
                      height="5.6"
                      rx="1.2"
                      stroke="currentColor"
                      strokeWidth="1.3"
                    />
                    <path
                      d="M4.8 6.2V4.6a2.2 2.2 0 0 1 4.4 0v1.6"
                      stroke="currentColor"
                      strokeWidth="1.3"
                    />
                  </svg>
                </span>
              ) : null}
            </span>

            <span className="game-result-level-stars" aria-hidden="true">
              {[0, 1, 2].map((starIdx) => (
                <MiniLevelStar
                  key={starIdx}
                  filled={starIdx < stars}
                  dimmed={!unlocked}
                />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ResultStatCard({
  labelCn,
  labelEn,
  value,
  maskIconUrl,
  customIcon,
  isTextValue = false,
  danger = false,
}: {
  labelCn: string;
  labelEn: string;
  value: React.ReactNode;
  maskIconUrl?: string;
  customIcon?: React.ReactNode;
  isTextValue?: boolean;
  danger?: boolean;
}) {
  return (
    <div
      className={`game-result-card ${
        danger ? "game-result-card--danger" : ""
      }`}
    >
      <div className="game-result-card-info">
        <div className="game-result-card-label">
          {labelCn}<span> / {labelEn}</span>
        </div>
        <div
          className={`game-result-card-value ${
            isTextValue ? "game-result-card-value--text" : ""
          }`}
        >
          {value}
        </div>
      </div>

      {maskIconUrl ? (
        <span
          className="game-result-mask-icon"
          style={{
            WebkitMaskImage: `url("${maskIconUrl}")`,
            maskImage: `url("${maskIconUrl}")`,
          }}
          aria-hidden="true"
        />
      ) : (
        customIcon
      )}
    </div>
  );
}

/** 钱包余额数字：扣款时平滑滚动递减 + 红闪脉冲 + 飘字 -¥N，重置/切换关卡时直接归位 */
function AnimatedWallet({ wallet }: { wallet: number }) {
  const [displayWallet, setDisplayWallet] = React.useState(wallet);
  const [deducting, setDeducting] = React.useState(false);
  const [floatBadge, setFloatBadge] = React.useState<{ id: number; amount: number } | null>(null);
  const prevWalletRef = React.useRef(wallet);
  const displayRef = React.useRef(wallet);
  const badgeIdRef = React.useRef(0);

  React.useEffect(() => {
    const prev = prevWalletRef.current;
    prevWalletRef.current = wallet;

    if (wallet >= prev) {
      displayRef.current = wallet;
      setDisplayWallet(wallet);
      setDeducting(false);
      setFloatBadge(null);
      return;
    }

    const from = displayRef.current;
    const to = wallet;
    const loss = prev - wallet;
    const duration = 440;
    const startTime = performance.now();
    let rafId = 0;

    badgeIdRef.current += 1;
    setDeducting(true);
    setFloatBadge({ id: badgeIdRef.current, amount: loss });

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      // easeOutCubic：起手快速跌落，末尾利落定格到目标余额
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = Math.round(from + (to - from) * eased);
      displayRef.current = nextVal;
      setDisplayWallet(nextVal);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    const flashTimer = window.setTimeout(() => setDeducting(false), 520);
    const badgeTimer = window.setTimeout(() => setFloatBadge(null), 820);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(flashTimer);
      window.clearTimeout(badgeTimer);
    };
  }, [wallet]);

  return (
    <span className={`game-hud-wallet-wrap${deducting ? " is-deducting" : ""}`}>
      <strong className="game-hud-wallet-value">¥ {displayWallet}</strong>
      {floatBadge && (
        <span key={floatBadge.id} className="game-hud-wallet-delta" aria-hidden="true">
          -¥{floatBadge.amount}
        </span>
      )}
    </span>
  );
}

function GameCountdown({
  currentLevel,
  remainingTimeProp,
}: {
  currentLevel: number;
  remainingTimeProp?: number;
}) {
  const storeRemainingTime = useGameTimerStore((state) => state.remainingTime);
  const remainingTime = remainingTimeProp ?? storeRemainingTime;
  const timerState =
    remainingTime <= 10 ? "critical" : remainingTime <= 20 ? "warning" : "normal";

  return (
    <div className={`game-hud-heading game-hud-timer--${timerState}`}>
      <div className="game-hud-level">
        <span>Level</span>
        <strong>{currentLevel}</strong>
      </div>
      <span className="game-hud-divider" aria-hidden="true" />
      <div
        className="game-hud-timer"
        role="timer"
        aria-label={`剩余时间 ${formatMmSs(remainingTime)}`}
      >
        {formatMmSs(remainingTime)}
      </div>
    </div>
  );
}

// =================================================================
// --- 主组件：GameHUD ---
// =================================================================
export const GameHUD: React.FC<GameHUDProps> = ({
  wallet,
  collisionCount,
  maxCollisions,
  difficultyStars,
  winText,
  loseText,
  loseCause,
  winSubText,
  loseSubText,
  timeLimitSec,
  remainingTime: remainingTimeProp,
  currentLevelIndex,
  maxUnlockedLevelIndex,
  currentLevel,
  totalLevels,
  gameResult,
  onRetry,
  onNextLevel,
  onExit,
  onSelectLevel,
  isLastLevel,
  isCustomLevel = false,
  hasBonusStar = false,
  bonusStarCollected = false,
  winStarSummary,
  levelProgress,
  levelIds,
}) => {
  const resolvedResultRemainingTime =
    remainingTimeProp ?? useGameTimerStore.getState().remainingTime;

  return (
    <>
      {!gameResult && (
        <>
          <GameCountdown
            currentLevel={currentLevel}
            remainingTimeProp={remainingTimeProp}
          />
          <div className="game-hud-stats" aria-label="当前关卡信息">
            <div className="game-hud-stat">
              <span className="game-hud-difficulty">难度</span>
              <span className="game-hud-stars" aria-label={`${difficultyStars} 星难度`}>
                {[1, 2, 3, 4].map((star) => (
                  <img key={star} src={`${BASE_IMG}${star <= difficultyStars ? "hud-star-filled.svg" : "hud-star-outline.svg"}`} alt="" />
                ))}
              </span>
            </div>
            <div className="game-hud-stat">
              <span className="game-hud-stat-label"><img src={`${BASE_IMG}hud-wallet.svg`} alt="" />钱包</span>
              <AnimatedWallet wallet={wallet} />
            </div>
            <div className="game-hud-stat">
              <span className="game-hud-stat-label"><img src={`${BASE_IMG}hud-collision.svg`} alt="" />碰撞</span>
              <strong
                key={collisionCount}
                className={collisionCount > 0 ? "game-hud-collision-warning" : undefined}
              >
                {maxCollisions != null ? `${collisionCount}/${maxCollisions}` : collisionCount}
              </strong>
            </div>
            {hasBonusStar && (
              <div className="game-hud-stat">
                <span className="game-hud-stat-label">
                  <img
                    src={`${BASE_IMG}${bonusStarCollected ? "hud-star-filled.svg" : "hud-star-outline.svg"}`}
                    alt=""
                  />
                  吉星
                </span>
                <strong className={bonusStarCollected ? "game-hud-bonus-collected" : undefined}>
                  {bonusStarCollected ? "1/1" : "0/1"}
                </strong>
              </div>
            )}
          </div>
        </>
      )}

      {gameResult && (
        <GameResultUI
          result={gameResult}
          collisionCount={collisionCount}
          wallet={wallet}
          winText={winText}
          loseText={loseText}
          loseCause={loseCause}
          winSubText={winSubText}
          loseSubText={loseSubText}
          timeLimitSec={timeLimitSec}
          remainingTime={resolvedResultRemainingTime}
          totalLevels={totalLevels}
          currentLevelIndex={currentLevelIndex}
          maxUnlockedLevelIndex={maxUnlockedLevelIndex}
          onRetry={onRetry}
          onNextLevel={onNextLevel}
          onExit={onExit}
          onSelectLevel={onSelectLevel}
          isLastLevel={isLastLevel}
          isCustomLevel={isCustomLevel}
          hasBonusStar={hasBonusStar}
          bonusStarCollected={bonusStarCollected}
          winStarSummary={winStarSummary}
          levelProgress={levelProgress}
          levelIds={levelIds}
        />
      )}
    </>
  );
};
