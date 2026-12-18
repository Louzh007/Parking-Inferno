type Position = { x: number; z: number };

export const DAMAGE_SPEED = 0.05;

// 固定障碍会把车退回上一帧，继续按油门会反复触碰同一面墙。
// 略大于一帧最大回退量（0.3 轮速 × 0.184 轮半径 × 2 帧步长，加甲板漂移）。
const RELEASE_DISTANCE = 0.13;

export function createVehicleContacts() {
  let blocked: (Position & { direction: number }) | null = null;
  const movingBodies = new Set<number>();

  return {
    beginStep({ x, z }: Position, wheelSpeed: number) {
      // 同一刚体的多个接触面可能分别触发 Rapier 的进入事件。
      if (movingBodies.size) movingBodies.clear();
      if (blocked && (wheelSpeed * blocked.direction < 0 ||
        (x - blocked.x) ** 2 + (z - blocked.z) ** 2 > RELEASE_DISTANCE ** 2)) {
        blocked = null;
      }
    },

    // 固定结构由移动预判和物理回调共用一次记录，动态障碍按刚体区分。
    record({ x, z }: Position, wheelSpeed: number, movingBody?: number) {
      const speed = Math.abs(wheelSpeed);
      if (speed < 0.01) return null;
      if (movingBody === undefined) {
        if (blocked) return null;
        blocked = { x, z, direction: Math.sign(wheelSpeed) };
      } else {
        if (movingBodies.has(movingBody)) return null;
        movingBodies.add(movingBody);
      }
      return speed > DAMAGE_SPEED ? "impact" : "scrape";
    },
  };
}
