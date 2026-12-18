import type { ParkingFacilityConfig } from "./gameLevels";

// 左右坐标是半圆的圆心。铺装、碰撞和车机地图共用这条中线。
export const median = {
  left: -6.17, right: 6.30, radius: .55, height: .125, pavingHeight: .105,
  segments: 24, lamps: [-5.36, 2.49],
} as const;

const [west, east] = median.lamps;
const clearance = .52;
export const medianFences: ParkingFacilityConfig[] = [
  [west + clearance, east - clearance],
  [east + clearance, median.right - .27],
].map(([start, end]) => ({
  kind: "fence", position: [(start + end) / 2, median.pavingHeight, 0],
  width: end - start, height: 1.15,
}));

// 一个凸包覆盖整段路肩，避免在圆弧和直线接缝处触发两次撞击。
export function medianHull() {
  const { left, right, radius, height, segments } = median;
  const points: number[] = [];
  for (const x of [left, right]) {
    for (let i = 0; i <= segments; i++) {
      const a = (x === left ? Math.PI : 0) + Math.PI * i / segments;
      const px = x + radius * Math.sin(a), z = radius * Math.cos(a);
      points.push(px, 0, z, px, height, z);
    }
  }
  return new Float32Array(points);
}
