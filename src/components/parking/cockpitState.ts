type Gear = "P" | "R" | "D";

// Shared by the HUD, the centre screen and the driver's instrument panel.
export function drivingReadout(speed: number, keys: { w: boolean; s: boolean },
  maxWheelSpeed = .79, maxDisplaySpeed = 120, selectedGear?: "D" | "R" | null) {
  const abs = Math.abs(speed);
  const gear: Gear = speed < -.006 ? "R"
    : speed > .006 ? "D"
    : selectedGear ?? (keys.s && !keys.w ? "R" : keys.w && !keys.s ? "D" : "P");
  const ratio = Math.min(1, abs / maxWheelSpeed);
  return { gear, ratio, kmh: abs < .006 ? 0 : Math.max(1, Math.round(ratio * maxDisplaySpeed)) };
}

export const CAMERA_START_MS = 650;
export const CAMERA_HOLD_MS = 8000;

export type ScreenMode = "home" | "map" | "loading" | "live" | "hold";
export type ScreenAction = "open" | "close" | "expand" | "music";

export const screen = { width: 600, height: 400 };
export const cards = {
  switchTrack: { x: 10, width: 170 },
  expand: { x: 188, width: 214 },
  open: { x: 410, width: 180 },
};

export function actionAt(mode: ScreenMode, x: number, y: number): ScreenAction | undefined {
  if (x < 0 || x > screen.width || y < 0 || y > screen.height) return;
  if (mode !== "home") return x < 127 && y < 61 ? "close" : undefined;
  if (y < 50) return;
  if (x >= cards.open.x) return "open";
  if (x >= cards.expand.x && x < cards.open.x - 4) return "expand";
  if (x <= cards.switchTrack.x + cards.switchTrack.width) return y >= 340 ? "music" : undefined;
}

// Manual opening and selecting R share the same camera. Closing in R suppresses
// automatic reopening until the next shift, without silencing proximity alerts.
export function createCameraSwitch() {
  let mode: ScreenMode = "home";
  let since = 0;
  let dismissed = false;
  let manual = false;
  function change(next: ScreenMode, now: number) {
    mode = next;
    since = now;
  }
  return (reverse: boolean, now: number, action?: ScreenAction) => {
    if (!reverse) dismissed = false;
    if (action === "close") {
      dismissed = reverse;
      change("home", now);
    } else if (action === "open") {
      dismissed = false;
      manual = true;
      change("loading", now);
    } else if (action === "expand") change("map", now);

    if ((mode === "home" || mode === "map") && reverse && !dismissed) {
      manual = false;
      change("loading", now);
    } else if (mode === "loading") {
      if (!manual && !reverse) change("home", now);
      else if (now - since >= CAMERA_START_MS) change(reverse ? "live" : "hold", now);
    } else if (mode === "live" && !reverse) {
      change("hold", now);
    } else if (mode === "hold") {
      if (reverse) change("live", now);
      else if (now - since >= CAMERA_HOLD_MS) change("home", now);
    }
    const progress = mode === "loading" ? (now - since) / CAMERA_START_MS
      : mode === "hold" ? 1 - (now - since) / CAMERA_HOLD_MS : 1;
    return { mode, progress };
  };
}
