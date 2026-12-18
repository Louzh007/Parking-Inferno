// A、B 两排车位之间的通道，朝 +X 进入。车身尺寸来自半比例 compact。
export const AISLE_Z = -.31;
export const ENTRY_X = -3.65;
export const RIVAL_HALF_LENGTH = .9162;
export const RIVAL_HALF_WIDTH = .4522;
export const RIVAL_TRAVEL_SECONDS = 10;
export function rivalStopSeconds(following: boolean) {
  return RIVAL_TRAVEL_SECONDS + (following ? 1 : 3);
}
export type RouteSide = 1 | -1;

const startX = 3, laneX = -6.35, radius = 1.7;
const tangentX = laneX + radius;
// 把过线位置放在判定线内一个浮点步长，避免加回半车长时向下舍入。
const finishX = ENTRY_X - RIVAL_HALF_LENGTH + Number.EPSILON * Math.abs(ENTRY_X);
const approach = startX - tangentX;
const arc = Math.PI * radius / 2;
const exit = finishX - tangentX;
const curveRatio = .82;

// 两条路线绕过柱子的距离不同。弯道匀速，直道加减速，车头都在第 10 秒到线。
function route(side: RouteSide) {
  const startZ = side * 7.1;
  const straight = Math.abs(startZ - AISLE_Z) - 2 * radius;
  const speed = (approach + straight + (2 * arc + exit) / curveRatio) / RIVAL_TRAVEL_SECONDS;
  const curveSpeed = speed * curveRatio;
  const bend1 = approach / speed;
  const lane = bend1 + arc / curveSpeed;
  const bend2 = lane + straight / speed;
  const aisle = bend2 + arc / curveSpeed;
  return { startZ, straight, curveSpeed, bend1, lane, bend2, aisle };
}

const fromStar = route(-1), fromSpawn = route(1);

/** 车头沿局部 +X，左转为正。seconds 是未被阻挡的行车时间。 */
export function rivalPose(side: RouteSide, seconds: number, following = false) {
  const { startZ, straight, curveSpeed, bend1, lane, bend2, aisle } = side < 0 ? fromStar : fromSpawn;
  const stop = rivalStopSeconds(following);
  const t = Math.min(stop, Math.max(0, seconds));
  const signaling = (t >= bend1 - .5 && t < lane) || (t >= bend2 - .5 && t < aisle);
  const turn: -1 | 0 | 1 = signaling ? (side > 0 ? -1 : 1) : 0;

  // 对余弦速度曲线积分，直道两端与相邻圆弧相切且速度连续。
  if (t < bend1) {
    const u = t / bend1;
    const progress = u + (1 - curveRatio) * Math.sin(Math.PI * u) / Math.PI;
    return { x: startX - approach * progress, z: startZ, yaw: side * Math.PI, turn };
  }
  if (t < lane) {
    const angle = (t - bend1) * curveSpeed / radius;
    const x = tangentX - radius * Math.sin(angle);
    const z = startZ - side * radius * (1 - Math.cos(angle));
    return { x, z, yaw: side * (Math.PI - angle), turn };
  }
  if (t < bend2) {
    const u = (t - lane) / (bend2 - lane);
    const progress = u - (1 - curveRatio) * Math.sin(2 * Math.PI * u) / (2 * Math.PI);
    const z = startZ - side * (radius + straight * progress);
    return { x: laneX, z, yaw: side * Math.PI / 2, turn };
  }
  if (t < aisle) {
    const angle = (t - bend2) * curveSpeed / radius;
    const x = tangentX - radius * Math.cos(angle);
    const z = AISLE_Z + side * radius * (1 - Math.sin(angle));
    return { x, z, yaw: side * (Math.PI / 2 - angle), turn };
  }
  if (t <= RIVAL_TRAVEL_SECONDS) {
    return { x: finishX - (RIVAL_TRAVEL_SECONDS - t) * curveSpeed, z: AISLE_Z, yaw: 0, turn };
  }
  // 玩家抢先时只探进半个车身，电脑抢先时驶入一个半车身。
  const duration = stop - RIVAL_TRAVEL_SECONDS;
  const stoppingDistance = (following ? 1 : 3) * RIVAL_HALF_LENGTH;
  const u = (t - RIVAL_TRAVEL_SECONDS) / duration;
  const distance = stoppingDistance * u*u*(3-2*u) + curveSpeed * duration * u*(1-u)**2;
  return { x: finishX + distance, z: AISLE_Z, yaw: 0, turn };
}
