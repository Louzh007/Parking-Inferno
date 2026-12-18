import { useEffect, useId, useRef, useState } from "react";
import { VEHICLES } from "../../config/vehicles";
import { VehiclePaintPicker, type VehiclePaintProps } from "./VehiclePaintPicker";
import { VEHICLE_PREVIEWS } from "./vehiclePreviews";
import { type LevelPicker, DrivingEnvironmentIcon, DrivingEnvironmentPanel } from "./DrivingEnvironmentPanel";
import "./game-settings.css";

interface GameToolbarProps extends VehiclePaintProps {
  levelPicker?: LevelPicker;
  onSelectModel: (model: string) => void;
  onExit?: () => void;
  exitLabel: string;
  onOpenEditor?: () => void;
  cameraMode?: "orbit" | "cockpit";
  onToggleCamera?: () => void;
}

export default function GameToolbar({ levelPicker, currentModel, paintId, onSelectPaint, onSelectModel, onExit, exitLabel, onOpenEditor, cameraMode = "orbit", onToggleCamera }: GameToolbarProps) {
  const [panel, setPanel] = useState<"environment" | "vehicle" | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const environmentId = useId();
  const environmentRef = useRef<HTMLDivElement>(null);
  const environmentButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!panel) return;
    const container = panel === "environment" ? environmentRef : settingsRef;
    const trigger = panel === "environment" ? environmentButton : triggerRef;
    const dismissOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setPanel(null);
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanel(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [panel]);

  return (
    <nav className="game-toolbar" aria-label="游戏操作" onKeyDown={(event) => {
      // Space can activate a focused button without also triggering a jump.
      if (event.key === " ") event.stopPropagation();
      // Resume driving directly after a selection, without requiring a canvas click.
      if (["w", "a", "s", "d"].includes(event.key.toLowerCase())) {
        setPanel(null);
        if (event.target instanceof HTMLElement) event.target.blur();
      }
    }}>
      {onExit && (
        <>
          <button type="button" className="game-toolbar-button" onClick={onExit} aria-label={exitLabel} title={exitLabel}>
            <img src="./image/arrow-left-s-line.svg" alt="" /><span>返回</span>
          </button>
          <span className="game-toolbar-divider" aria-hidden="true" />
        </>
      )}
      {onOpenEditor && (
        <>
          <button type="button" className="game-toolbar-button game-toolbar-button--custom" onClick={onOpenEditor} aria-label="自定义地图">
            <img src="./image/parking-box-line.svg" alt="" /><span>自定义</span>
          </button>
          <span className="game-toolbar-divider" aria-hidden="true" />
        </>
      )}
      {onToggleCamera && (
        <>
          <button
            type="button"
            className="game-toolbar-button game-toolbar-button--camera"
            onClick={(event) => {
              onToggleCamera();
              // Return WASD to driving after a pointer click; preserve keyboard navigation.
              if (event.detail > 0) event.currentTarget.blur();
            }}
            aria-label={cameraMode === "cockpit" ? "切换到车外视角（V）" : "切换到车内视角（V）"}
            title={cameraMode === "cockpit" ? "切换到车外视角（V）" : "切换到车内视角（V）"}
            aria-pressed={cameraMode === "cockpit"}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="2.5" />
              <path d="m3.5 9.5 6.1 1.7m10.9-1.7-6.1 1.7M12 14.5V21" />
            </svg>
            <span>{cameraMode === "cockpit" ? "车内视角" : "车外视角"}</span>
            <kbd aria-hidden="true">V</kbd>
          </button>
          <span className="game-toolbar-divider" aria-hidden="true" />
        </>
      )}
      <div className="game-toolbar-settings game-toolbar-environment" ref={environmentRef} onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPanel(null);
      }}>
        <button ref={environmentButton} type="button" className="game-toolbar-button" aria-label="环境" title="环境"
          onClick={() => setPanel(panel === "environment" ? null : "environment")}
          aria-expanded={panel === "environment"} aria-controls={environmentId}>
          <DrivingEnvironmentIcon /><span>环境</span>
        </button>
        {panel === "environment" && <DrivingEnvironmentPanel id={environmentId} levelPicker={levelPicker} />}
      </div>
      <span className="game-toolbar-divider" aria-hidden="true" />
      <div className="game-toolbar-settings" ref={settingsRef} onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPanel(null);
      }}>
        <button ref={triggerRef} type="button" className="game-toolbar-button" aria-label="设置" title="设置" onClick={() => setPanel(panel === "vehicle" ? null : "vehicle")} aria-expanded={panel === "vehicle"} aria-controls={panelId}>
          <img src="./image/settings-line.svg" alt="" /><span>设置</span>
        </button>
        {panel === "vehicle" && (
          <section id={panelId} className="game-settings-panel" aria-label="车辆设置">
            <div className="game-settings-section">
              <h2><img src="./image/paint-brush-fill.svg" alt="" />车漆选择</h2>
              <VehiclePaintPicker currentModel={currentModel} paintId={paintId} onSelectPaint={onSelectPaint} compact />
            </div>
            <div className="game-settings-section">
              <h2><img src="./image/MI.svg" alt="" />车型选择</h2>
              <ul className="game-settings-models">
                {VEHICLES.filter((vehicle) => vehicle.id !== currentModel).reverse().map((vehicle) => (
                  <li key={vehicle.id}>
                    <button type="button" aria-label={`选择${vehicle.label}`} onClick={() => {
                      // Keep the panel open so the newly selected car's paint is immediately available.
                      triggerRef.current?.focus();
                      onSelectModel(vehicle.id);
                    }}>
                      <img src={VEHICLE_PREVIEWS[vehicle.id].image} alt={vehicle.label} />
                      {VEHICLE_PREVIEWS[vehicle.id].hoverImage ? (
                        <img className="game-settings-model-hover" src={VEHICLE_PREVIEWS[vehicle.id].hoverImage} alt="" aria-hidden="true" />
                      ) : (
                        <span className="game-settings-model-hover game-settings-model-hover--text" aria-hidden="true">
                          <strong>xiaomi {vehicle.label.replace("小米 ", "")}</strong>
                          <span>立即体验</span>
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </div>
    </nav>
  );
}
