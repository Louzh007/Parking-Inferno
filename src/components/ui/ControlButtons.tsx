import { useCallback, useEffect, useRef, type PointerEvent } from "react";
import {
  runtimeVehicleState,
  useInputStore,
  type KeyPressedState,
  type TouchGear,
} from "../state";
import { TouchDriveControls } from "./TouchDriveControls";

type Key = keyof KeyPressedState;
type Action = Key | "brake" | "gas";
const labels = { a: "左转", d: "右转", w: "前进", s: "倒车", space: "跳跃", brake: "刹车", gas: "油门" };

interface ControlProps {
  compact: boolean;
  enableSpaceJump: boolean;
}

// Keyboard and fingers can hold the same input. Release only the source that ended.
function useDrivingInput(enableSpaceJump: boolean, compact: boolean) {
  const held = useRef(new Map<number | string, Action>());

  const syncKeys = useCallback((overrideGear?: TouchGear) => {
    const activeGear = overrideGear ?? useInputStore.getState().gear ?? "D";
    const next = { w: false, a: false, s: false, d: false, space: false };
    for (const input of held.current.values()) {
      // The existing driving model brakes when both pedals are pressed.
      if (input === "brake") next.w = next.s = true;
      else if (input === "gas") {
        if (activeGear === "R") next.s = true;
        else next.w = true;
      } else next[input] = true;
    }
    useInputStore.setState({ keys: next });
  }, []);

  const change = useCallback((source: number | string, action?: Action) => {
    if (action) held.current.set(source, action);
    else if (!held.current.delete(source)) return;
    syncKeys();
  }, [syncKeys]);

  // 移动端激活 D/R 挂档状态，切回桌面端时恢复 null
  useEffect(() => {
    if (compact) {
      if (useInputStore.getState().gear === null) {
        useInputStore.getState().setGear("D");
      }
      return () => {
        runtimeVehicleState.steerInput = null;
        useInputStore.getState().setGear(null);
      };
    }
    runtimeVehicleState.steerInput = null;
    useInputStore.getState().setGear(null);
  }, [compact]);

  useEffect(() => {
    const inputs = held.current;
    const reset = () => {
      inputs.clear();
      useInputStore.getState().resetKeys();
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input:not([type=radio]), textarea, [contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (key === "w" || key === "a" || key === "s" || key === "d") change(key, key);
      if (enableSpaceJump && key === " " && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        change(key, "space");
      }
    };
    const keyUp = (event: KeyboardEvent) => change(event.key.toLowerCase());
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", reset);
    window.addEventListener("pagehide", reset);
    document.addEventListener("visibilitychange", reset);
    const orientation = window.matchMedia("(orientation: portrait)");
    orientation.addEventListener("change", reset);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", reset);
      window.removeEventListener("pagehide", reset);
      document.removeEventListener("visibilitychange", reset);
      orientation.removeEventListener("change", reset);
      reset();
    };
  }, [enableSpaceJump, change]);

  const handleGearChange = useCallback((nextGear: TouchGear) => {
    useInputStore.getState().setGear(nextGear);
    syncKeys(nextGear);
  }, [syncKeys]);

  const release = (event: PointerEvent) => change(event.pointerId);
  const bind = (action: Action) => ({
    "aria-label": labels[action],
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      change(event.pointerId, action);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  });

  return { bind, change, handleGearChange };
}

export default function ControlButtons({ compact, enableSpaceJump }: ControlProps) {
  const { bind, change, handleGearChange } = useDrivingInput(enableSpaceJump, compact);
  const keys = useInputStore(state => state.keys);
  const gear = useInputStore(state => state.gear) ?? "D";

  if (compact) {
    const brakePressed = keys.w && keys.s;
    const gasPressed = !brakePressed && (gear === "R" ? keys.s : keys.w);
    return (
      <TouchDriveControls
        enableSpaceJump={enableSpaceJump}
        onPedalChange={change}
        gasPressed={gasPressed}
        brakePressed={brakePressed}
        spacePressed={keys.space}
        onGearChange={handleGearChange}
      />
    );
  }

  const key = (letter: Key) => (
    <button type="button" {...bind(letter)}
      className={`game-key-wrapper ${letter === "space" ? "game-key-wrapper--space" : ""} ${keys[letter] ? "active" : ""}`}>
      <span className="layer-glow" />
      <span className="layer-border" />
      <span className="layer-inner-shadow" />
      <span className="layer-body"><span className="key-text">{letter.toUpperCase()}</span></span>
    </button>
  );
  return (
    <div id="Control_f_game">
      <div className="Control_s_game controls-row">
        <div className="wasd-stack">
          <div className="wasd-row w-row">{key("w")}</div>
          <div className="wasd-row asd-row">{key("a")}{key("s")}{key("d")}</div>
        </div>
        {enableSpaceJump && key("space")}
      </div>
    </div>
  );
}
