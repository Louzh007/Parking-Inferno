import type { RapierCollider, RapierContext, RapierRigidBody } from "@react-three/rapier";
import { Quaternion, Vector3 } from "three";
import type { VehicleConfig } from "../../config/vehicles";

// Clockwise in the driver's frame, starting at the nose. Distances are measured
// from the edge of the vehicle footprint in world units, Infinity means clear.
export type ParkingRadar = { distances: number[]; alerts?: number[] };

export function createParkingRadar(): ParkingRadar {
  return { distances: Array(8).fill(Infinity) };
}

const FRONT = [0, 7, 1];
const REAR = [4, 5, 3];
const SIDES = [2, 6];
const BUMPERS = [...FRONT, ...REAR];
const BUMPER_RANGE = 1.15;

export function nearestParkingHazard(radar: ParkingRadar, speed: number) {
  if (Math.abs(speed) < .006) return null;
  const sectors = speed < 0 ? REAR : FRONT;
  const distances = radar.alerts ?? radar.distances;
  // Prefer the centre for a wall parallel to the bumper, including float noise.
  let sector = sectors[0];
  for (const i of sectors) {
    if (distances[i] + .01 < distances[sector]) sector = i;
  }
  for (const i of SIDES) {
    if (distances[i] < distances[sector]) sector = i;
  }
  const distance = distances[sector];
  return Number.isFinite(distance) ? { sector, distance } : null;
}

function isObstacle(collider: RapierCollider) {
  const data = collider.parent()?.userData as { type?: string } | undefined;
  return data?.type !== "ground";
}

/** Sweep shallow strips across the full bumper, so a thin post can't fall between rays.
 * The vertical extent (.04–.62) covers raised curbs and closed barrier arms. */
export function createParkingScanner(rapier: RapierContext["rapier"], footprint: VehicleConfig["footprint"]) {
  const { centerX, halfLength, halfWidth } = footprint;
  const bumper = new rapier.Cuboid(.025, .29, halfWidth / 3);
  const side = new rapier.Cuboid(halfLength, .29, .025);
  const corner = new rapier.Cuboid(.08, .29, .08);
  const q = new Quaternion(), pos = new Vector3(), origin = new Vector3(), dir = new Vector3();

  return function sample(world: RapierContext["world"], car: RapierRigidBody, radar: ParkingRadar, rearOnly = false) {
    const { distances } = radar;
    const p = car.translation(), r = car.rotation();
    pos.set(p.x, p.y, p.z);
    q.set(r.x, r.y, r.z, r.w);
    function sweep(x: number, z: number, dx: number, dz: number, shape: typeof bumper, range: number) {
      origin.set(centerX + x, .33, z).applyQuaternion(q).add(pos);
      dir.set(dx, 0, dz).normalize().applyQuaternion(q);
      const hit = world.castShape(origin, q, dir, shape, 0, range, true,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, car, isObstacle);
      return hit?.time_of_impact ?? Infinity;
    }

    const alerts = radar.alerts ??= Array(8).fill(Infinity);
    alerts.fill(Infinity);
    if (rearOnly) distances.fill(Infinity);
    for (const i of rearOnly ? REAR : BUMPERS) {
      const longitudinal = i === 0 || i === 1 || i === 7 ? 1 : -1;
      const lateral = i === 0 || i === 4 ? 0 : i < 4 ? 1 : -1;
      const previous = distances[i];
      alerts[i] = distances[i] = sweep(longitudinal * (halfLength - .025), lateral * halfWidth * 2 / 3,
        longitudinal, 0, bumper, BUMPER_RANGE);
      if (!rearOnly && lateral) {
        const diagonal = sweep(longitudinal * (halfLength - .08), lateral * (halfWidth - .08),
          longitudinal, lateral, corner, .55);
        distances[i] = Math.min(distances[i], diagonal);
        // Don't let a parallel wall mask a farther obstacle directly in the car's path.
        if (diagonal + .001 < previous) alerts[i] = distances[i];
      }
    }
    if (rearOnly) return;
    for (const i of SIDES) {
      const lateral = i === 2 ? 1 : -1;
      const previous = distances[i];
      distances[i] = sweep(0, lateral * (halfWidth - .025), 0, lateral, side, .55);
      // A car parallel to the driver's door should stay visible without constant beeping.
      if (Number.isFinite(previous) && distances[i] + .001 < previous) alerts[i] = distances[i];
    }
  };
}
