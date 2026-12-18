/** 现有车辆宽约 1、轴距约 1.5，环境以约 0.5 游戏单位 / 米匹配车辆比例。 */
const unitsPerMeter = 0.5;

export const ENTRANCE_DIMENSIONS = {
  defaultWidth: 3.6 * unitsPerMeter,
  minWidth: 3.2 * unitsPerMeter,
  boothWidth: 1.6 * unitsPerMeter,
  boothDepth: 1.6 * unitsPerMeter,
  boothHeight: 2.4 * unitsPerMeter,
  boothSideMargin: 1.3,
  oppositeSideMargin: 0.2,
} as const;

/** 编辑器、模型和碰撞共用的入口平面。翻转只镜像局部 Z，岗亭仍在车道左侧。 */
export function getParkingEntrancePlan(requestedWidth: number, flipZ = false) {
  const width = Math.max(ENTRANCE_DIMENSIONS.minWidth, requestedWidth);
  const zSign = flipZ ? -1 : 1;
  const bollards = [-width / 2 - 0.1, width / 2 + 0.1].flatMap((x) =>
    // 靠近来车侧的一对柱子向闸杆收拢，中心距从 0.9 缩至 0.45。
    [-1.35, 0.25].map((z) => ({ x, z: z * zSign })),
  );
  return {
    width, zSign,
    booth: {
      x: -width / 2 - 0.62, z: -0.75 * zSign,
      width: ENTRANCE_DIMENSIONS.boothWidth,
      depth: ENTRANCE_DIMENSIONS.boothDepth,
      height: ENTRANCE_DIMENSIONS.boothHeight,
    },
    hinge: { x: -width / 2 - 0.12, z: -0.2 * zSign },
    bollards,
    bounds: {
      minX: -width / 2 - ENTRANCE_DIMENSIONS.boothSideMargin,
      maxX: width / 2 + ENTRANCE_DIMENSIONS.oppositeSideMargin,
      minZ: flipZ ? -0.35 : -1.45,
      maxZ: flipZ ? 1.45 : 0.35,
    },
  };
}
