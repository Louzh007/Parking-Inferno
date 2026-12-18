import type { RefObject } from "react";
import type { RapierRigidBody } from "@react-three/rapier";
import type { ParkingFacilityConfig } from "../../config/gameLevels";
import ParkingEntrance from "./ParkingEntrance";
import { ParkingFenceSection } from "./ParkingFence";
import ParkingCarport from "./ParkingCarport";
import ConcreteBarrier from "./ConcreteBarrier";

/** 关卡与自定义地图共用的设施入口；不参与外围边界生成。 */
export default function ParkingFacility({ config, carRigidBodyRef, rails }: {
  rails?: boolean | "coast";
  config: ParkingFacilityConfig;
  carRigidBodyRef: RefObject<RapierRigidBody | null>;
}) {
  const { kind, position, rotationY, width, depth, height, flipZ } = config;
  if (kind === "entrance") {
    return <ParkingEntrance position={position} rotationY={rotationY} width={width} flipZ={flipZ}
      carRigidBodyRef={carRigidBodyRef} />;
  }
  if (kind === "fence") {
    return <ParkingFenceSection rails={rails} position={position} rotationY={rotationY} length={width} height={height} />;
  }
  if (kind === "barrier") {
    return <ConcreteBarrier position={position} rotationY={rotationY} width={width} depth={depth} height={height} />;
  }
  return <ParkingCarport position={position} rotationY={rotationY} width={width}
    depth={depth ?? 3.4} height={height} />;
}
