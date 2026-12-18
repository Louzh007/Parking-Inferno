import { jetRows, runwayHalfWidth } from "./carrierLayout";
import { hitsBarrier, type Barrier } from "./parkingCollision";
import type { VehicleConfig } from "./vehicles";
import type { GameLevel } from "./gameLevels";

export type Zone = readonly [number, number, number, number];

export function wallZones(level: GameLevel): Barrier[] {
  // The editor still supports rotated, movable walls. Campaign walls are axis-aligned.
  if (!level.theme || level.theme === "city") return [];
  const zones = level.walls.map<Barrier>(({ position: [x,y,z], args: [w,h,d] }) =>
    [x - w/2, x + w/2, z - d/2, z + d/2, y + h/2]);
  // 固定护栏也要在提交车辆位姿前阻挡，持续加速时 Rapier 不会重复触发进入事件。
  if (level.theme === "coast") {
    for (const item of level.facilities ?? []) {
      if (item.kind !== "fence" || item.rotationY) continue;
      const { position: [x,,z], width, depth = .12 } = item;
      zones.push([x-width/2, x+width/2, z-depth/2, z+depth/2]);
    }
  }
  return zones;
}

function ramp(t: number) {
  const v = Math.max(0, Math.min(1, t));
  return v * v * (3 - 2*v);
}

// 速度以每个 60 Hz 步长的位移计。对原有的「先减重力，再移动」求和，
// 让两个半步、一次整步和低帧率下的多步沿同一条抛物线运动。
export function jumpStep(height: number, velocity: number, pressed: boolean, dt: number) {
  const step = dt * 60;
  const gravity = .3 * dt;
  if (pressed) velocity += height <= .001 ? .15 : .15 * .8;
  const next = height + step * (velocity - gravity / 2) - gravity / 2;
  return next > 0 ? { height: next, velocity: velocity - gravity } : { height: 0, velocity: 0 };
}

// The whole lot is icy. The packed snow near the bays only helps a little;
// getting down to a crawl is what gives the player precise control again.
export function iceSlip(z: number, speed: number) {
  return (.82 + .18 * ramp((z - 2) / 2.4)) * ramp((Math.abs(speed) - .03) / .11);
}

// Wheel speeds are in radians per 60 Hz tick. Zero slip keeps dry-road drag.
export function rollingSpeed(speed: number, braking: boolean, slip: number, step: number) {
  const retention = braking ? .9 + .084 * slip : .95 + .045 * slip;
  const next = speed * Math.pow(retention, step);
  return Math.abs(next) < .01 ? 0 : next;
}

// Tyres respond gradually even after the driver unwinds the wheel.
export function iceSteering(previous: number, steer: number, slip: number, dt: number) {
  if (!slip) return steer;
  return steer + (previous-steer) * Math.exp(-dt / (.24*slip*slip));
}

// Resolve the old momentum in the new body frame. Integrating the damping
// over the tick keeps the sideways carry consistent at different frame rates.
export function lateralVelocity(previous: number, speed: number, turn: number, slip: number, dt: number) {
  if (!slip || !speed || dt <= 0) return 0;
  const decay = dt / (.08 + 1.12 * slip * slip);
  const drag = Math.exp(-decay);
  const next = previous * drag + speed * Math.sin(turn) * slip * (1 - drag) / decay;
  const limit = Math.abs(speed) * .84 * slip;
  return Math.min(limit, Math.max(-limit, next));
}

export function deckRoll(t: number) {
  return .028 * Math.sin(t * .84) + .008 * Math.sin(t * 1.72);
}

export function deckDrift(t: number, speed: number) {
  return -deckRoll(t) * .069 * ramp((Math.abs(speed) - .04) / .16);
}

export const SAND_PERIOD = 22;
export function sandGust(seconds: number) {
  const t = seconds % SAND_PERIOD;
  return ramp((t - 3) / 2.5) * ramp((11 - t) / 3);
}

// Only crossing the first pair of parked aircraft starts the launch cycle.
export const launchTriggerZ = jetRows[0] - 1.5;
export const flightPeriod = 22;
export const warningSeconds = 6;
export const runwayX = 0;
export const runwayStrip: Zone = [-runwayHalfWidth, runwayHalfWidth, -74, 54];
const takeoffZ = 42;
const travelFactor = 10;
const clearZ = -62;
const jetHalfLength = 4.24;

export function flightEvent(elapsed: number | null) {
  const t = elapsed === null ? 0 : elapsed % flightPeriod;
  const travel = Math.max(0, t - warningSeconds);
  const z = takeoffZ - travelFactor*travel*travel;
  const rise = Math.max(0, -z - 47);
  const y = .004*rise*rise;
  const phase = elapsed === null ? "idle" : t < warningSeconds ? "warning"
    : z > clearZ ? "passing" : "clear";
  const zone: Zone | null = phase === "passing"
    ? [-runwayHalfWidth, runwayHalfWidth, z-jetHalfLength, z+jetHalfLength] : null;
  const seconds = elapsed === null ? 0 : Math.ceil((travel > 0 ? flightPeriod : 0) + warningSeconds - t);
  return { x: runwayX, y, z, travel, pitch: Math.min(.33, rise*.013), zone, phase,
    seconds, warning: phase === "warning", closed: phase === "warning" || phase === "passing" };
}

export type DeckFlight = ReturnType<typeof flightEvent>;

// Solve for the tail crossing between frames. The jet can still pass over
// the far end of the deck after its collision zone has cleared the runway.
export function jetWakeStart(flight: DeckFlight, carZ: number) {
  if (!flight.travel || flight.z + jetHalfLength > carZ || carZ > takeoffZ + jetHalfLength) return null;
  // Let the tail clear the car before the spray arrives.
  return Math.sqrt((takeoffZ + jetHalfLength - carZ) / travelFactor) + .3;
}

export function jetWakeStrength(age: number) {
  return ramp(age / .12) * ramp((1.4 - age) / 1.12);
}

// Inset strips of the moving model's top-down silhouette, in deck coordinates.
// [half width, front Z, back Z]. The runway strip is only for guidance.
const flightStrips = [
  [.10, -4, 3.7], [.20, -3.34, 3.7], [.42, -1.74, 3.68],
  [.66, -1.1, 3.55], [.81, -.55, 3.15],
  [1.25, .24, 1.96], [1.8, .53, 1.94], [2.4, .76, 1.92],
  [3, 1.04, 1.87], [1.62, 3.44, 3.89],
] as const;

export function flightContact(previous: DeckFlight, next: DeckFlight,
  x: number, z: number, yaw: number, footprint: VehicleConfig["footprint"]) {
  if (next.phase !== "passing" && previous.phase !== "passing") return null;
  // Sweep toward -Z between rendered poses. Stop testing once clear of the deck.
  const start = previous.z;
  const end = Math.max(next.z, clearZ);
  if (start < end || z < end - 6 || z > start + 6) return null;
  const touches = (to: number) => flightStrips.some(([w, front, back]) =>
    hitsBarrier(x, z, yaw, footprint, Infinity, [[next.x-w, next.x+w, to+front, start+back]]));
  if (!touches(end)) return null;
  // Find the first contact even when a slow frame spans the entire wing.
  let clear = start, hit = end;
  for (let i = 0; i < 10; i++) {
    const mid = (clear + hit) / 2;
    if (touches(mid)) hit = mid;
    else clear = mid;
  }
  return flightEvent(warningSeconds + Math.sqrt((takeoffZ - hit) / travelFactor));
}

export function deckNotice(flight: DeckFlight, safe: boolean, z: number) {
  if (flight.phase === "idle") return z > 14 ? "" : "前方两侧蓝色区域可避险";
  if (flight.phase === "clear" || (flight.zone && flight.zone[3] < z - 1.5)) {
    const hint = z > -20 ? "沿跑道前进 · 左侧 B-3" : "左侧 B-3 · 建议侧方倒入";
    return `clear|${flight.seconds}|${hint}`;
  }
  if (flight.phase === "passing") return safe ? "passing||战机通过中 · 保持停车" : "passing||战机接近 · 立即避让";
  return safe ? `safe|${flight.seconds}|整车已离开跑道`
    : `warning|${flight.seconds}|${z > -18 ? "驶入两侧避险区" : "整车驶出黄线"}`;
}
