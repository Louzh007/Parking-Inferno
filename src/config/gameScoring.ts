import type { LevelStarFlags } from "./levelProgress";

export type CockpitPhase = "starting" | "driving" | "failed";

export function outsideSpawn(
  pos: { x: number; z: number },
  spawn: readonly [number, number, number],
) {
  const dx = pos.x - spawn[0], dz = pos.z - spawn[2];
  return dx * dx + dz * dz > 2.5 * 2.5;
}

// 只在首次驶离起步区和切换视角时更新。返回起点或换车都不会恢复资格。
export function updateCockpitPhase(
  phase: CockpitPhase,
  inCockpit: boolean,
  leavingSpawn: boolean,
): CockpitPhase {
  if (phase === "failed" || (phase === "starting" && !leavingSpawn)) return phase;
  return inCockpit ? "driving" : "failed";
}

export function evaluateWin({
  collisionCount, hasBonusStar, collected, inCockpit, cockpitPhase,
}: {
  collisionCount: number;
  hasBonusStar: boolean;
  collected: boolean;
  inCockpit: boolean;
  cockpitPhase: CockpitPhase;
}): LevelStarFlags {
  return {
    noHit: collisionCount === 0,
    bonusStar: hasBonusStar && collected,
    // 自定义地图可能在起步区内就能完成入库。
    cockpit: inCockpit && cockpitPhase !== "failed",
  };
}

export function computeWinScoreLabel(
  collisionCount: number,
  achievedThisRun: LevelStarFlags,
): string {
  if (achievedThisRun.noHit && achievedThisRun.bonusStar && achievedThisRun.cockpit) {
    return "人车合一";
  }
  if (collisionCount === 0) return "完美入库";
  if (collisionCount === 1) return "稳健入库";
  if (collisionCount === 2) return "惊险入库";
  return "极限入库";
}
