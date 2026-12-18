// The shaft, rails and stacked materials move as one strip behind the U-shaped lot.
// Reuse the offset for the slab cutout, the rendered props and the radar.
export const siteStripZ = -5.52;
export const roofBarriers = [
  [-5.95, 5.95, siteStripZ-.13, siteStripZ+.13],
  [-5.7, -1.7, siteStripZ-1.65, siteStripZ-.13],
  [1.8, 5.8, siteStripZ-1.65, siteStripZ-.13],
  [-1.7, 1.8, siteStripZ-2.28, siteStripZ-.13],
  [-7.6, -3, -11.15, -8.45],
  [8.5, 11.1, -11.1, -7.8],
] as const;

export const hoistX = -6.45;
export const loadHalfWidth = .58;
export const loadHalfDepth = .95;

function ease(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2*u);
}

export const innerHoistX = -.45;
export const hoistLaneWidth = 1.44;
// 黄格两侧各留 0.08，车位线、占位车和吊物共用同一条通道中线。
export const innerAisleHalfWidth = hoistLaneWidth / 2 + .08;
export const hoistLanes = [hoistX, innerHoistX] as const;
export const cranePeriod = 14;

// Both trolleys use the same lift and traverse. The second reaches the
// central aisle six seconds after the first crosses the entrance.
function hoistPose(seconds: number, x: number) {
  const t = seconds % cranePeriod;
  const lift = 1 - ease((t-.2)/2.55) + ease((t-5.25)/2.55);
  const bottom = .27 + 2.78 * lift;
  const z = -2.85 + 5.7 * (ease((t-1.2)/5.6) - ease((t-8)/5.75));
  const zone: [number, number, number, number] | null = bottom <= .83
    ? [x-loadHalfWidth, x+loadHalfWidth, z-loadHalfDepth, z+loadHalfDepth] : null;
  const warning = zone ? "吊物通过，请停车等候" : t < 3 ? "吊物即将下降，留意黄线" : "";
  return { warning, zone, z, bottom };
}

export const craneEvent = (seconds: number) => hoistPose(seconds, hoistX);
export const innerCraneEvent = (seconds: number) => hoistPose(seconds + cranePeriod - 6, innerHoistX);

export function createHoists() {
  return [craneEvent, innerCraneEvent].map(sample => ({
    sample, elapsed: 0, pose: sample(0),
  }));
}

export type Hoists = ReturnType<typeof createHoists>;

// Only a lowered load can hit the car. The hatch and the warning are safe.
export function advanceHoist(hoist: Hoists[number], seconds: number,
  overlaps: (zone: NonNullable<typeof hoist.pose.zone>) => boolean) {
  hoist.elapsed = seconds;
  hoist.pose = hoist.sample(seconds);
  return hoist.pose.zone !== null && overlaps(hoist.pose.zone);
}
