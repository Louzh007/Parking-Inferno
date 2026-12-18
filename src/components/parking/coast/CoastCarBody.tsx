import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { ConvexHullCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import type { Group } from "three";
import type { CoastCar } from "../../../config/coastTraffic";
import { createCoastCarLights } from "./coastCarLights";

export default function CoastCarBody({ car, visual, scale, hull }: {
  car: CoastCar;
  visual: Group;
  scale: number;
  hull: Float32Array;
}) {
  const body = useRef<RapierRigidBody>(null);
  const lights = useRef<ReturnType<typeof createCoastCarLights> | null>(null);
  useEffect(() => {
    const controller = createCoastCarLights(visual);
    lights.current = controller;
    return () => controller.dispose();
  }, [visual]);
  const initial = useMemo(() => car.pose, [car]);

  useFrame(() => {
    const rb = body.current;
    if (!rb || !car.elapsed) return;
    const { x, z, yaw } = car.pose;
    // 停车模型和凸包已统一朝 -Z，路线的零角度朝 +X。
    const half = (yaw - Math.PI/2) / 2;
    rb.setNextKinematicTranslation({ x, y: 0, z });
    rb.setNextKinematicRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
    lights.current?.update(car.reverse, car.turn, car.braking, car.elapsed);
  }, -.3);

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} userData={{ type: "coast-car" }}
      position={[initial.x, 0, initial.z]} rotation={[0, initial.yaw - Math.PI/2, 0]}>
      <ConvexHullCollider args={[hull]} />
      <group scale={scale} dispose={null}><primitive object={visual} /></group>
    </RigidBody>
  );
}
