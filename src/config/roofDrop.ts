import { hitsBarrier } from "./parkingCollision";
import type { VehicleConfig } from "./vehicles";

// 与 U 形场地的后墙相接，沿 +X 留出向外挪车的开口。
// 预警、墙体、雷达和车身检测共用 [左, 右, 后, 前, 高]。
export const roofDropZones = [
  [4.7, 8.4, -5.35, -5.05, 1.1],
  [4.7, 8.4, -1.05, -.75, 1.1],
] as const;

export function createRoofDrop() {
  return { elapsed: -1, bottom: 4, landed: false };
}
export type RoofDrop = ReturnType<typeof createRoofDrop>;

export function startRoofDrop(drop: RoofDrop) {
  if (drop.elapsed >= 0) return false;
  drop.elapsed = 0;
  return true;
}

export function advanceRoofDrop(
  drop: RoofDrop, dt: number, player: { x: number; y: number; z: number; yaw: number },
  footprint: VehicleConfig["footprint"],
) {
  if (drop.elapsed < 0 || dt <= 0) return null;
  // 墙体落定后再保留半秒扬尘。下落停止后由普通墙体处理碰撞。
  drop.elapsed = Math.min(1.5, drop.elapsed + dt);
  if (Math.abs(drop.elapsed - 1) < 1e-9) drop.elapsed = 1;
  if (drop.landed || drop.elapsed <= .5) return null;
  const previous = drop.bottom;
  const fall = Math.min(1, (drop.elapsed - .5) * 2);
  drop.bottom = 4 * (1 - fall * fall);

  // 检查本帧扫过的整个高度，避免低帧率跳过车顶。车顶阈值与工地吊物一致。
  const roof = player.y + .83;
  if (drop.bottom <= roof && previous + roofDropZones[0][4] >= player.y &&
    hitsBarrier(player.x, player.z, player.yaw, footprint, Infinity, roofDropZones)) {
    drop.bottom = Math.min(previous, roof);
    return "crushed";
  }
  if (fall === 1) {
    drop.landed = true;
    return "landed";
  }
  return null;
}
