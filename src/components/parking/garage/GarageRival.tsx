import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import type { Group } from "three";
import { soundEvent } from "../../../audio/events";
import { advanceGarageRace, rivalParked, type GarageRace } from "../../../config/garageRace";
import { RIVAL_HALF_LENGTH, RIVAL_HALF_WIDTH } from "../../../config/garageRivalRoute";
import type { VehicleConfig } from "../../../config/vehicles";
import { useGameTimerStore } from "../../state";
import GarageRivalVisual, { type RivalSignals } from "./GarageRivalVisual";

export default function GarageRival({ race, running, player, vehicle, onLost }: {
  race: GarageRace;
  running: boolean;
  player: RefObject<RapierRigidBody | null>;
  vehicle: VehicleConfig;
  onLost: () => void;
}) {
  const body = useRef<RapierRigidBody>(null);
  const visual = useRef<Group>(null);
  const signals = useRef<RivalSignals>({ turn: 0, braking: false });

  // 玩家在 -0.5 提交目标位置，Rapier 在 -0.2 推进，同一帧先判断玩家是否过线。
  useFrame((_, delta) => {
    const rb = body.current, car = player.current;
    if (!running || !car || !rb || rivalParked(race)) return;
    const racing = !race.winner;
    const { x, z } = car.nextTranslation();
    const q = car.nextRotation();
    const yaw = 2 * Math.atan2(q.y, q.w);
    const spawning = !race.pose;
    if (advanceGarageRace(race, {x,z,yaw}, vehicle.footprint,
      useGameTimerStore.getState().remainingTime, Math.min(delta, .1))) {
      soundEvent({ type: "scene", cue: "horn" });
    }
    const pose = race.pose;
    if (!pose) return;
    const p = { x: pose.x, y: 0, z: pose.z };
    const rotation = { x: 0, y: Math.sin(pose.yaw/2), z: 0, w: Math.cos(pose.yaw/2) };
    if (spawning) {
      rb.setTranslation(p, true);
      rb.setRotation(rotation, true);
      visual.current!.visible = true;
    }
    rb.setNextKinematicTranslation(p);
    rb.setNextKinematicRotation(rotation);
    signals.current.turn = pose.turn;
    signals.current.braking = race.braking;
    if (racing && race.winner === "rival") onLost();
  }, -.4);

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[0,-20,0]}
      userData={{ type: "garage-rival" }}>
      <CuboidCollider args={[RIVAL_HALF_LENGTH,.35,RIVAL_HALF_WIDTH]} position={[0,.37,0]} />
      <group ref={visual} visible={false} name="garage-rival">
        <GarageRivalVisual signals={signals} />
      </group>
    </RigidBody>
  );
}
