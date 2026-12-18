import { useFrame } from "@react-three/fiber";
import { useRef } from "react";

// Only trim supersampling. HUD and the logical viewport stay at native size.
// Ignore loading spikes, tab switches and the first second of a new scene.
export function DrivingResolution({ onLimit }: { onLimit: (limit: number) => void }) {
  const sample = useRef({ seconds: -1, frames: 0, fast: 0 });
  useFrame(({ viewport }, dt) => {
    const s = sample.current;
    if (dt <= 0 || dt > .2 || document.hidden) return;
    s.seconds += dt;
    if (s.seconds < 0) return;
    s.frames++;
    if (s.seconds < 2) return;
    const fps = s.frames / s.seconds;
    s.seconds = s.frames = 0;
    s.fast = fps > 56 ? s.fast + 1 : 0;
    const limit = viewport.dpr;
    const max = Math.min(1.5, window.devicePixelRatio);
    if (fps < 42 && limit > 1) {
      onLimit(Math.max(1, limit - .25));
    } else if (s.fast >= 5 && limit < max) {
      s.fast = 0;
      onLimit(Math.min(1.5, limit + .25));
    }
  });
  return null;
}
