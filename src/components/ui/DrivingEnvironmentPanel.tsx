import { GAME_LEVELS } from "../../config/gameLevels";
import type { LevelProgressMap } from "../../config/levelProgress";
import { useEffect, useId, useRef, useState } from "react";
import { RiArrowDownSLine, RiCheckLine, RiHazeLine, RiLockLine, RiMoonClearLine, RiRainyLine, RiSunFoggyLine, RiSunLine, RiTimeLine } from "react-icons/ri";
import { getLighting, useDrivingEnvironment } from "../../config/drivingEnvironment";
import { AudioSettingsPanel } from "./AudioMixer";

const PERIODS = ([
  { id: "dawn", label: "清晨", icon: RiSunFoggyLine },
  { id: "day", label: "正午", icon: RiSunLine },
  { id: "dusk", label: "黄昏", icon: RiHazeLine },
  { id: "night", label: "夜晚", icon: RiMoonClearLine },
] as const).map((option) => {
  const { sky, horizon } = getLighting({ period: option.id, rain: false });
  return { ...option, background: `linear-gradient(${sky}, ${horizon} 70%)` };
});

export function DrivingEnvironmentIcon() {
  const { rain, period } = useDrivingEnvironment();
  const Icon = rain ? RiRainyLine : PERIODS.find(({ id }) => id === period)?.icon ?? RiSunLine;
  return <Icon size={17} aria-hidden="true" />;
}

export interface LevelPicker {
  levelIndex: number;
  maxUnlockedLevelIndex: number;
  levelProgress?: LevelProgressMap;
  onSelect: (index: number) => void;
}

function levelName(level: (typeof GAME_LEVELS)[number]) {
  return level.districtLot ? "旧城区" : level.label;
}

function LevelSelect({ picker }: { picker: LevelPicker }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = useId();
  const current = GAME_LEVELS[picker.levelIndex];
  const currentLabel = current
    ? `${String(picker.levelIndex + 1).padStart(2, "0")} · ${levelName(current)}`
    : "";

  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  // Focus the current option as soon as the list opens.
  useEffect(() => {
    if (open) optionRefs.current[picker.levelIndex]?.focus();
  }, [open, picker.levelIndex]);

  // Close when clicking anywhere outside the picker.
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  const moveFocus = (from: number, step: 1 | -1) => {
    let next = from;
    for (let i = 0; i < GAME_LEVELS.length; i += 1) {
      next = (next + step + GAME_LEVELS.length) % GAME_LEVELS.length;
      if (next <= picker.maxUnlockedLevelIndex) {
        optionRefs.current[next]?.focus();
        return;
      }
    }
  };

  return (
    <div
      ref={rootRef}
      className="game-level-picker"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // Close only the level list; the surrounding environment panel stays open.
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }}
    >
      <span className="game-level-picker-label">切换关卡</span>
      <button
        ref={triggerRef}
        type="button"
        className="game-level-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`切换关卡：${currentLabel}`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        <span className="game-level-trigger-text">{currentLabel}</span>
        <RiArrowDownSLine size={18} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={listId}
          className="game-level-list"
          role="listbox"
          aria-label="关卡列表"
          onKeyDown={(event) => {
            const focused = optionRefs.current.findIndex((option) => option === document.activeElement);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              moveFocus(focused, event.key === "ArrowDown" ? 1 : -1);
            } else if (event.key === "Home" || event.key === "End") {
              event.preventDefault();
              optionRefs.current[event.key === "Home" ? 0 : picker.maxUnlockedLevelIndex]?.focus();
            } else if (event.key === "Tab") {
              setOpen(false);
            }
          }}
        >
          {GAME_LEVELS.map((level, index) => {
            const locked = index > picker.maxUnlockedLevelIndex;
            const selected = index === picker.levelIndex;
            return (
              <button
                key={level.id}
                ref={(element) => { optionRefs.current[index] = element; }}
                type="button"
                role="option"
                className="game-level-option"
                aria-selected={selected}
                disabled={locked}
                onClick={() => {
                  if (locked) return;
                  picker.onSelect(index);
                  close(true);
                }}
              >
                <span className="game-level-option-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="game-level-option-name">{levelName(level)}</span>
                {locked
                  ? <RiLockLine size={14} aria-hidden="true" />
                  : selected && <RiCheckLine size={16} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DrivingEnvironmentPanel({ id, levelPicker }: { id: string; levelPicker?: LevelPicker }) {
  const group = useId();
  const theme = levelPicker ? GAME_LEVELS[levelPicker.levelIndex]?.theme : undefined;
  const fixedWeather = theme === "garage" || theme === "iceland";
  const noRain = theme === "desert";
  const { period, rain, setPeriod, setRain } = useDrivingEnvironment();

  return (
    <section id={id} className="game-settings-panel game-environment-panel" aria-label="驾驶环境">
      {levelPicker && <LevelSelect picker={levelPicker} />}
      {!fixedWeather && <>
      <div className="game-settings-section">
        <h2 id={group}><RiTimeLine size={17} aria-hidden="true" />时段</h2>
        <div className="game-periods" role="radiogroup" aria-labelledby={group}>
          {PERIODS.map((option) => (
            <label key={option.id} className="game-period">
              <input
                type="radio"
                name={group}
                value={option.id}
                checked={period === option.id}
                onChange={() => setPeriod(option.id)}
              />
              <svg className={`game-period-sky game-period-sky--${option.id}`} style={{ background: option.background }}
                viewBox="0 0 60 46" aria-hidden="true">
                {option.id === "night" ? (
                  <>
                    <path d="M40 7a7 7 0 1 0 7 9A8 8 0 0 1 40 7" fill="#fff6cf" />
                    <path d="M10 13h2m11-7h1m-5 14h1m11-6h1m20-5h1m-4 15h2" stroke="#fff" />
                  </>
                ) : (
                  <circle cx={option.id === "dawn" ? 19 : 39} cy={option.id === "day" ? 13 : 26} r="6.5" fill="#fffbd9" />
                )}
                <path d="M0 29 9 24 25 32 38 30 52 24 60 28V46H0Z" fill="currentColor" opacity=".48" />
                <path d="M0 31 15 35 24 34 35 37 60 28V46H0Z" fill="currentColor" />
                <path d="M37 36 22 46H39Z" fill="white" opacity=".33" />
              </svg>
              {option.label}
            </label>
          ))}
        </div>
      </div>
      {!noRain && <button type="button" className="game-rain" role="switch" aria-checked={rain} onClick={() => setRain(!rain)}>
        <RiRainyLine size={17} aria-hidden="true" />降雨
        <span aria-hidden="true" />
      </button>}
      </>}
      <AudioSettingsPanel embedded />
    </section>
  );
}
