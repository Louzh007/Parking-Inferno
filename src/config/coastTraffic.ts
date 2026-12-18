import { COAST_CHALLENGE } from "./coastChallenge";
import { hitsBarrier } from "./parkingCollision";
import type { VehicleConfig } from "./vehicles";

type Pose = { x: number; z: number; yaw: number };
type Footprint = VehicleConfig["footprint"];
export type CoastCar = {
  pose: Pose;
  footprint: Footprint;
  height: number;
  progress: number;
  elapsed: number;
  reverse: boolean;
  braking: boolean;
  turn: -1 | 0 | 1;
};

// 以车头为 +X。E-1 先直退避开 E-2，再沿圆弧倒入通道，短暂停车换挡。
const warning = .8, reverseEnd = 3.25, forwardStart = reverseEnd + .25;
const straight = 2.23, radius = 1.05, bend = 1.42;
const startX = 9.9, startZ = 4.82;
const joinX = startX - straight - radius * Math.sin(bend);
const joinZ = startZ + radius * (1 - Math.cos(bend));
const laneX = 7.8;
const speed = 2.65, ramp = .85;
const finish = (lead: boolean) => (lead ? forwardStart : warning) + ramp +
  (lead ? joinZ + 9.25 : 9.57 + 6.45) / speed;

function route(lead: boolean, seconds: number): Pose {
  if (lead && seconds < forwardStart) {
    const t = Math.min(1, Math.max(0, (seconds - warning) / (reverseEnd - warning)));
    const distance = (straight + radius * bend) * t*t*(3 - 2*t);
    const yaw = Math.max(0, (distance - straight) / radius);
    return { x: startX - Math.min(straight, distance) - radius * Math.sin(yaw),
      z: startZ + radius * (1 - Math.cos(yaw)), yaw };
  }
  // 匀加速起步，沿通道错峰行驶，在封闭停车场远端靠护栏减速停下。
  const t = Math.max(0, seconds - (lead ? forwardStart : warning));
  const remaining = finish(lead) - seconds;
  const distance = speed * (t < ramp ? t*t / (2*ramp)
    : t - ramp/2 - Math.max(0, ramp - remaining) ** 2 / (2*ramp));
  const z = (lead ? joinZ : 9.57) - distance;
  // 横向使用三次 Hermite 插值，倒车结束时和前进起步时车头方向一致。
  const pullOver = z < -1.35;
  const x0 = pullOver ? laneX : lead ? joinX : 7.15;
  const dx = (pullOver ? 10.25 : laneX) - x0;
  const span = pullOver ? 4.9 : 5;
  const u = Math.min(1, (pullOver ? -1.35 - z : distance) / span);
  const slope = lead && !pullOver ? 1 / Math.tan(bend) : 0;
  const x = x0 + dx*u*u*(3-2*u) + slope*span*u*(1-u)**2;
  const lateral = 6*dx*u*(1-u)/span + slope*(1-u)*(1-3*u);
  return { x, z, yaw: Math.atan2(1, lateral) };
}

function createCar(lead: boolean): CoastCar {
  // passenger-pack 的 sedan 受 E 排进深限制，compact 使用半比例。
  return {
    pose: route(lead, 0), progress: 0, elapsed: 0,
    footprint: { centerX: 0, halfLength: lead ? 1.222 : .9162, halfWidth: lead ? .5443 : .4522 },
    height: lead ? .753 : .74, braking: false, reverse: false, turn: 0,
  };
}

export function createCoastTraffic() {
  return { started: false, lead: createCar(true), follow: createCar(false), hornCooldown: 0 };
}

export type CoastTraffic = ReturnType<typeof createCoastTraffic>;

export function touchesCoastCar(player: Pose, footprint: Footprint, car: CoastCar, margin = 0, pose = car.pose) {
  const dx = player.x - pose.x, dz = player.z - pose.z;
  if (Math.abs(dx) > 4 || Math.abs(dz) > 4) return false;
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  const l = car.footprint.halfLength + margin, w = car.footprint.halfWidth + margin;
  return hitsBarrier(dx*c - dz*s, dx*s + dz*c, player.yaw - pose.yaw, footprint, Infinity, [[-l,l,-w,w]]);
}

function advanceCar(car: CoastCar, ahead: CoastCar | null, player: Pose, footprint: Footprint, dt: number) {
  const lead = !ahead;
  const end = finish(lead);
  if (car.progress >= end) return false;
  car.elapsed += dt;
  const near = touchesCoastCar(player, footprint, car, .15, route(lead, Math.min(end, car.progress + .45)));
  const next = Math.min(end, car.progress + dt * (near ? .45 : 1));
  const pose = route(lead, next);
  const blocked = touchesCoastCar(player, footprint, car, .1, pose);
  const waiting = ahead && touchesCoastCar(ahead.pose, ahead.footprint, car, .3, pose);
  if (!blocked && !waiting) {
    car.progress = next;
    car.pose = pose;
  }
  const t = car.progress;
  car.braking = blocked || !!waiting || near || (lead && t >= reverseEnd - .35 && t < forwardStart)
    || (t >= end - ramp && t < end);
  car.reverse = lead && t < reverseEnd;
  car.turn = !lead && car.pose.z > 5 ? -1 : 0;
  return blocked;
}

// 玩家先提交下一帧位置，NPC 再决定能否移动。被挡住时保持原位，不追赶墙钟。
export function advanceCoastTraffic(traffic: CoastTraffic, player: Pose, footprint: Footprint, dt: number) {
  if (!traffic.started) {
    const [x,,z] = COAST_CHALLENGE.bonusStarPos!;
    // 取车身纵轴上离星星最近的点，正向和倒车接近都有约 12 米预警距离。
    const dx = x - player.x, dz = z - player.z;
    const c = Math.cos(player.yaw), s = Math.sin(player.yaw);
    const { centerX, halfLength } = footprint;
    const along = Math.max(centerX - halfLength, Math.min(centerX + halfLength, dx*c - dz*s));
    if (Math.hypot(dx - along*c, dz + along*s) > 6) return false;
    traffic.started = true;
  }
  const { lead, follow } = traffic;
  traffic.hornCooldown = Math.max(0, traffic.hornCooldown - dt);
  let blocked = advanceCar(lead, null, player, footprint, dt);
  if (lead.pose.z < 4.6) {
    blocked = advanceCar(follow, lead, player, footprint, dt) || blocked;
  }
  if (!blocked || traffic.hornCooldown > 0) return false;
  traffic.hornCooldown = 3;
  return true;
}
