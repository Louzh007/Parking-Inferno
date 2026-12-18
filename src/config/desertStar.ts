import type { VehicleConfig } from "./vehicles";

// 餐厅左前方 → 左侧通道外的黄虚线。每到一站都要等玩家再次接近。
const stops = [{ x: -8.8, z: -9.8 }, { x: -6.75, z: 5.42 }];
const trigger = 3.5;
const speed = 7.8;
const edge = 10.85; // 围栏内侧 11.4，留出晶体和光圈的宽度。
const inside = (value: number) => Math.min(edge, Math.max(-edge, value));

export function createDesertStar([x,,z]: [number, number, number]) {
  return { x, z, leg: 0, flying: false, lift: 0, travelled: 0 };
}
export type DesertStar = ReturnType<typeof createDesertStar>;

export function advanceDesertStar(
  star: DesertStar, player: { x: number; z: number; yaw: number },
  car: VehicleConfig["footprint"], dt: number,
) {
  const target = stops[star.leg];
  if (!target || dt <= 0) return;
  const cx = player.x + car.centerX * Math.cos(player.yaw);
  const cz = player.z - car.centerX * Math.sin(player.yaw);
  const rx = cx - star.x, rz = cz - star.z;
  const range = Math.hypot(rx, rz);
  if (!star.flying && range > trigger) return;
  star.flying = true;

  const dx = target.x - star.x, dz = target.z - star.z;
  const distance = Math.hypot(dx, dz);
  // 落点前减速，起飞时立即让开车头。限步使低帧率下也能及时改变方向。
  const dodge = Math.max(0, 1 - star.travelled / 8);
  const step = Math.min(speed + 4 * dodge, Math.sqrt(40 * distance)) * Math.min(dt, .05);
  const radius = Math.hypot(car.halfLength, car.halfWidth) + .78;
  if (distance <= step) {
    star.x = target.x;
    star.z = target.z;
    star.leg++;
    star.flying = false;
    star.lift = star.travelled = 0;
    return;
  }

  let ux = dx / distance, uz = dz / distance;
  const along = rx*ux + rz*uz;
  const cross = ux*rz - uz*rx;
  // 车身外接圆加上星体半径和反应余量。每帧按车身位置重算切线，绕行中保持同侧。
  if (along > 0 && along < distance + radius && Math.abs(cross) < radius) {
    const r = Math.max(range, .001);
    const tangent = Math.min(1, radius/r);
    const forward = range < radius ? -Math.min(.8, (radius-range)/Math.max(step, .001))
      : Math.sqrt(1 - tangent*tangent);
    // 前一段沿北侧向西，后一段沿西侧向南，沿场内一侧的切线绕行。
    const sideways = -Math.sqrt(1 - forward*forward);
    ux = (rx*forward - rz*sideways)/r;
    uz = (rz*forward + rx*sideways)/r;
  }
  // 被围栏截断时沿栏杆滑行，保持避让速度。
  if (Math.abs(star.x + ux * step) > edge) uz = Math.sign(uz);
  if (Math.abs(star.z + uz * step) > edge) ux = Math.sign(ux);
  star.x = inside(star.x + ux * step);
  star.z = inside(star.z + uz * step);
  star.travelled += step;
  // 飞行中抬高星体，避开左排停放车辆；落地光圈始终标出当前平面位置。
  const u = Math.min(1, star.travelled / 2, Math.hypot(target.x-star.x, target.z-star.z) / 2);
  star.lift = 1.05 * u*u*(3 - 2*u);
}
