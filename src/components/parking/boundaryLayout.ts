import type { LevelBoundaryConfig } from "../../config/gameLevels";

type Point2 = [number, number];

export interface FenceRun {
  start: Point2;
  end: Point2;
}

export interface FenceLayout {
  runs: FenceRun[];
  height: number;
  baseY: number;
  thickness: number;
  panelWidth: number;
}

/** 外围只承担场地限制：四边始终闭合，入口设施由关卡单独摆放。 */
export function buildFenceLayout(boundary: LevelBoundaryConfig): FenceLayout {
  const size = Math.max(1, boundary.size);
  const thickness = Math.max(0.06, boundary.thickness ?? 0.12);
  const height = Math.max(0.5, boundary.height ?? 1.65);
  const radius = size / 2 + thickness / 2;
  return {
    runs: [
      { start: [-radius, -radius], end: [radius, -radius] },
      { start: [-radius, radius], end: [radius, radius] },
      { start: [-radius, -radius], end: [-radius, radius] },
      { start: [radius, -radius], end: [radius, radius] },
    ],
    height,
    baseY: (boundary.centerY ?? height / 2) - height / 2,
    thickness,
    panelWidth: Math.max(0.5, boundary.panelWidth ?? 2.5),
  };
}

/** 可独立摆放的一段栅栏；与外围共用网片、立柱和碰撞生成逻辑。 */
export function buildFenceSectionLayout(length: number, height = 1.65): FenceLayout {
  const halfLength = Math.max(0.5, length) / 2;
  return {
    runs: [{ start: [-halfLength, 0], end: [halfLength, 0] }],
    height: Math.max(0.5, height), baseY: 0, thickness: 0.12, panelWidth: 2.5,
  };
}
