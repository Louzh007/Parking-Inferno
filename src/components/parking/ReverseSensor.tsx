import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier, type RapierRigidBody } from "@react-three/rapier";
import { soundEvent } from "../../audio/events";
import type { VehicleConfig } from "../../config/vehicles";
import {
  createParkingRadar, createParkingScanner, nearestParkingHazard, type ParkingRadar,
} from "./parkingRadar";

export function ReverseSensor({ body, speed, footprint, radar, enabled = false }: {
  body: RefObject<RapierRigidBody | null>;
  speed: RefObject<number>;
  footprint: VehicleConfig["footprint"];
  radar?: RefObject<ParkingRadar>;
  enabled?: boolean;
}) {
  const { world, rapier } = useRapier();
  const last = useRef(-1);
  const fallback = useMemo(createParkingRadar, []);
  const sample = useMemo(() => createParkingScanner(rapier, footprint), [rapier, footprint]);

  useFrame(({ clock }) => {
    const car = body.current;
    const data = radar?.current ?? fallback;
    const rearOnly = !enabled;
    if (!car || (rearOnly && speed.current >= -.006)) {
      if (last.current !== -1) {
        data.distances.fill(Infinity);
        data.alerts?.fill(Infinity);
      }
      last.current = -1;
      return;
    }
    if (clock.elapsedTime - last.current < (rearOnly ? .055 : 1 / 15)) return;
    last.current = clock.elapsedTime;
    sample(world, car, data, rearOnly);
    const hazard = nearestParkingHazard(data, speed.current);
    if (hazard) {
      const { sector, distance } = hazard;
      const side = sector === 0 || sector === 4 ? 0 : sector < 4 ? 1 : -1;
      // Foley shortens the beep interval as distance decreases.
      soundEvent({ type: "proximity", distance, side });
    }
  });
  return null;
}
