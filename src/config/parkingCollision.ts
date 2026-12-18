// Omit the top for closed map edges and other barriers that must always block.
export type Barrier = readonly [left: number, right: number, back: number, front: number, top?: number];

// The kinematic car is advanced by the input loop. Test the proposed pose
// before committing it, even if the player holds the accelerator against a wall.
// Project onto both the world axes and the two car axes (separating axes test).
// A non-negative depth is contact.
export function barrierDepth(
  x: number, z: number, yaw: number,
  { centerX, halfLength, halfWidth }: import("./vehicles").VehicleConfig["footprint"],
  edge: number,
  barriers: readonly Barrier[],
  onContact?: (index: number) => void,
  vehicleBottom = -Infinity,
) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const a = Math.abs(c), b = Math.abs(s);
  const cx = x + centerX * c, cz = z - centerX * s;
  const ex = halfLength * a + halfWidth * b, ez = halfLength * b + halfWidth * a;
  let depth = Math.max(Math.abs(cx) + ex, Math.abs(cz) + ez) - edge;
  let contact = -1;
  for (let i = 0; i < barriers.length; i++) {
    const [left, right, back, front, top] = barriers[i];
    if (top !== undefined && vehicleBottom > top) continue;
    if (cx + ex < left || cx - ex > right || cz + ez < back || cz - ez > front) continue;
    const dx = cx - (left + right) / 2, dz = cz - (back + front) / 2;
    const w = (right - left) / 2, d = (front - back) / 2;
    const overlap = Math.min(
      ex + w - Math.abs(dx), ez + d - Math.abs(dz),
      halfLength + w*a + d*b - Math.abs(dx*c - dz*s),
      halfWidth + w*b + d*a - Math.abs(dx*s + dz*c),
    );
    if (overlap > depth) {
      depth = overlap;
      contact = i;
    }
  }
  if (depth >= 0 && contact >= 0) onContact?.(contact);
  return depth;
}

export function hitsBarrier(...args: Parameters<typeof barrierDepth>) {
  return barrierDepth(...args) >= 0;
}
