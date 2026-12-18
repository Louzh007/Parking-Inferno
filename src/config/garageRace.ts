import { AISLE_Z, ENTRY_X, RIVAL_HALF_LENGTH, RIVAL_HALF_WIDTH, RIVAL_TRAVEL_SECONDS, rivalPose, rivalStopSeconds, type RouteSide } from "./garageRivalRoute";
import { hitsBarrier } from "./parkingCollision";
import type { VehicleConfig } from "./vehicles";

type Footprint = VehicleConfig["footprint"];
const rivalCar = { centerX: 0, halfLength: RIVAL_HALF_LENGTH, halfWidth: RIVAL_HALF_WIDTH };
type Pose = { x: number; z: number; yaw: number };
export type GarageRace = {
  winner: "player" | "rival" | null;
  side: RouteSide;
  pose: ReturnType<typeof rivalPose> | null;
  progress: number;
  braking: boolean;
  hornCooldown: number;
};

export function createGarageRace(): GarageRace {
  return { winner: null, side: 1, pose: null, progress: 0, braking: false, hornCooldown: 0 };
}

export function rivalParked(race: GarageRace) {
  return race.progress >= rivalStopSeconds(race.winner === "player");
}

// 只认通道入口处的保险杠中心。允许倒车抢位，隔着车排经过不算。
export function entersAisle({ x, z, yaw }: Pose, car: Footprint) {
  const c = Math.cos(yaw);
  if (Math.abs(c) < .6) return false;
  const end = car.centerX + Math.sign(c) * car.halfLength;
  const bumper = x + end * c;
  return bumper >= ENTRY_X && bumper <= ENTRY_X + 1 &&
    Math.abs(z - end * Math.sin(yaw) - AISLE_Z) <= .64;
}

// 两辆车都是运动学刚体。将玩家转到对手局部坐标系，双方提交移动前做同一套检测。
export function touchesRival(player: Pose, car: Footprint, rival: Pose, margin = 0) {
  const dx = player.x - rival.x, dz = player.z - rival.z;
  const c = Math.cos(rival.yaw), s = Math.sin(rival.yaw);
  const l = RIVAL_HALF_LENGTH + margin, w = RIVAL_HALF_WIDTH + margin;
  return hitsBarrier(dx*c - dz*s, dx*s + dz*c, player.yaw - rival.yaw, car, Infinity, [[-l,l,-w,w]]);
}

// 返回本帧是否鸣笛。进度只随实际行驶增加，被挡住时不会在第十秒自动获胜。
export function advanceGarageRace(race: GarageRace, player: Pose, car: Footprint, remaining: number, dt: number) {
  if (rivalParked(race) || remaining <= 0) return false;
  // 抢位结果只决定最终停车深度，玩家提前进入也照常发车。
  if (!race.winner && entersAisle(player, car)) race.winner = "player";
  if (remaining > 65) return false;
  if (!race.pose) {
    race.side = player.z < AISLE_Z ? 1 : -1;
    race.pose = rivalPose(race.side, 0);
    return false;
  }

  race.hornCooldown = Math.max(0, race.hornCooldown - dt);
  const following = race.winner === "player";
  const near = touchesRival(player, car, rivalPose(race.side, race.progress + .5, following), .15);
  const proposed = race.progress + dt * (near ? .4 : 1);
  const limit = race.winner ? rivalStopSeconds(following) : RIVAL_TRAVEL_SECONDS;
  const progress = proposed >= limit - 1e-9 ? limit : proposed;
  const next = rivalPose(race.side, progress, following);
  const blocked = touchesRival(player, car, next, .08);
  race.braking = near || blocked || progress >= RIVAL_TRAVEL_SECONDS;
  if (!blocked) {
    race.pose = next;
    race.progress = progress;
    if (!race.winner && entersAisle(next, rivalCar)) race.winner = "rival";
  }
  if ((near || blocked) && race.hornCooldown <= 0) {
    race.hornCooldown = 3;
    return true;
  }
  return false;
}
