import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  useRapier,
  type CollisionEnterPayload,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ENTRANCE_DIMENSIONS, getParkingEntrancePlan } from "../../config/parkingEntrance";

type Position = [number, number, number];
type Finish = "panel" | "steel" | "glass" | "concrete" | "silver" | "red" | "white" | "lamp";

export interface ParkingEntranceProps {
  /** 入口中心；默认朝向场内的 -Z，rotationY 可以整体转向。 */
  position: Position;
  rotationY?: number;
  /** 与围栏预留的通道宽度保持一致，按项目世界单位计。 */
  width?: number;
  /** 上下镜像入口平面，保持岗亭在局部左侧。 */
  flipZ?: boolean;
  carRigidBodyRef: RefObject<RapierRigidBody | null>;
  onCollision?: () => void;
}

interface EntranceMesh {
  finish: Finish;
  geometry: THREE.BufferGeometry;
}

/** 先按材质合并静态小构件，岗亭的窗框、墙板和柱子不各占一次 draw call。 */
function makeEntranceModel(width: number, flipZ: boolean) {
  const buckets = new Map<Finish, THREE.BufferGeometry[]>();
  const plan = getParkingEntrancePlan(width);
  const mirroredPlan = getParkingEntrancePlan(width, flipZ);
  const { zSign } = mirroredPlan;
  const boothCenterX = plan.booth.x;
  const boothCenterZ = plan.booth.z;
  // 窗框、屋檐、室内小件使用同一模板变换，尺寸修改后细节仍然贴合。
  const boothScale = new THREE.Vector3(
    ENTRANCE_DIMENSIONS.boothWidth / 1.8,
    ENTRANCE_DIMENSIONS.boothHeight / 2.2225,
    ENTRANCE_DIMENSIONS.boothDepth / 1.65,
  );
  let assemblyTransform = new THREE.Matrix4().compose(
    new THREE.Vector3(boothCenterX, 0, boothCenterZ), new THREE.Quaternion(), boothScale,
  );
  const add = (
    finish: Finish,
    geometry: THREE.BufferGeometry,
    position: Position,
    rotation: Position = [0, 0, 0],
  ) => {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(1, 1, 1),
    );
    geometry.applyMatrix4(matrix);
    geometry.applyMatrix4(assemblyTransform);
    const list = buckets.get(finish) ?? [];
    list.push(geometry);
    buckets.set(finish, list);
  };
  const box = (finish: Finish, size: Position, p: Position, r?: Position) =>
    add(finish, new THREE.BoxGeometry(...size), p, r);
  const cylinder = (
    finish: Finish,
    radius: number,
    height: number,
    p: Position,
    r?: Position,
  ) => add(finish, new THREE.CylinderGeometry(radius, radius, height, 12), p, r);

  const boothX = 0;
  const boothZ = 0;
  const boothWidth = 1.8;
  const boothDepth = 1.65;
  const boothHeight = 2.12;
  const x0 = boothX - boothWidth / 2;
  const x1 = boothX + boothWidth / 2;
  const z0 = boothZ - boothDepth / 2;
  const z1 = boothZ + boothDepth / 2;

  box("concrete", [2.1, 0.1, 1.95], [boothX, 0.05, boothZ]);
  box("steel", [boothWidth, 0.075, boothDepth], [boothX, 0.135, boothZ]);
  for (const x of [x0 + 0.035, x1 - 0.035]) {
    for (const z of [z0 + 0.035, z1 - 0.035]) {
      box("steel", [0.07, boothHeight - 0.15, 0.07], [x, (boothHeight + 0.15) / 2, z]);
    }
  }

  // 四面窗下墙裙、玻璃和细窗框；前面右侧留出完整玻璃门的分格。
  for (const z of [z0 + 0.025, z1 - 0.025]) {
    box("panel", [boothWidth - 0.1, 0.72, 0.05], [boothX, 0.53, z]);
    box("glass", [boothWidth - 0.1, 0.84, 0.012], [boothX, 1.34, z]);
    box("panel", [boothWidth - 0.08, 0.22, 0.055], [boothX, 1.94, z]);
    for (const y of [0.9, 1.78]) {
      box("steel", [boothWidth - 0.06, 0.045, 0.065], [boothX, y, z]);
    }
    for (const offset of [-0.3, 0.32]) {
      box("steel", [0.035, 0.9, 0.06], [boothX + offset, 1.34, z]);
    }
    for (let seam = -2; seam <= 2; seam++) {
      box("silver", [0.007, 0.63, 0.002], [boothX + seam * 0.29, 0.53, z + (z < boothZ ? -0.027 : 0.027)]);
    }
  }
  for (const x of [x0 + 0.025, x1 - 0.025]) {
    box("panel", [0.05, 0.72, boothDepth - 0.1], [x, 0.53, boothZ]);
    box("glass", [0.012, 0.84, boothDepth - 0.1], [x, 1.34, boothZ]);
    box("panel", [0.055, 0.22, boothDepth - 0.08], [x, 1.94, boothZ]);
    for (const y of [0.9, 1.78]) {
      box("steel", [0.065, 0.045, boothDepth - 0.06], [x, y, boothZ]);
    }
    box("steel", [0.06, 0.9, 0.035], [x, 1.34, boothZ]);
  }
  // 门的两条竖框、门槛、银色踢脚板和把手。
  for (const x of [boothX + 0.28, x1 - 0.085]) {
    box("steel", [0.035, 1.62, 0.065], [x, 0.97, z0 - 0.014]);
  }
  box("silver", [0.48, 0.18, 0.008], [boothX + 0.57, 0.31, z0 - 0.035]);
  cylinder("silver", 0.011, 0.16, [boothX + 0.36, 1.02, z0 - 0.065]);
  box("silver", [0.018, 0.018, 0.05], [boothX + 0.36, 0.95, z0 - 0.045]);
  box("silver", [0.018, 0.018, 0.05], [boothX + 0.36, 1.09, z0 - 0.045]);

  // 屋檐用三层薄板组成，侧光下能看到边缘厚度。
  box("steel", [2.09, 0.075, 1.96], [boothX, 2.105, boothZ]);
  box("panel", [2.16, 0.065, 2.02], [boothX, 2.175, boothZ]);
  box("steel", [2.19, 0.015, 2.05], [boothX, 2.215, boothZ]);
  box("lamp", [1.22, 0.012, 0.035], [boothX, 2.058, z0 - 0.095]);
  cylinder("silver", 0.025, 1.99, [x0 - 0.055, 1.05, z0 - 0.055]);
  box("silver", [0.065, 0.05, 1.89], [x0 - 0.055, 2.055, boothZ]);

  // 外挂机与格栅、室内桌椅：只用低面数实体，玻璃内依然有真实层次。
  box("panel", [0.23, 0.44, 0.63], [x0 - 0.12, 0.71, boothZ + 0.16]);
  box("steel", [0.009, 0.34, 0.51], [x0 - 0.24, 0.71, boothZ + 0.16]);
  for (let i = 0; i < 9; i++) {
    box("silver", [0.014, 0.013, 0.51], [x0 - 0.247, 0.57 + i * 0.035, boothZ + 0.16]);
  }
  box("panel", [1.25, 0.045, 0.42], [boothX - 0.04, 0.72, boothZ + 0.38]);
  for (const dx of [-0.52, 0.52]) {
    box("steel", [0.025, 0.57, 0.32], [boothX + dx - 0.04, 0.42, boothZ + 0.38]);
  }
  box("steel", [0.42, 0.28, 0.032], [boothX - 0.1, 0.96, boothZ + 0.42]);
  box("glass", [0.37, 0.22, 0.008], [boothX - 0.1, 0.96, boothZ + 0.399]);
  box("steel", [0.035, 0.1, 0.04], [boothX - 0.1, 0.8, boothZ + 0.42]);
  box("steel", [0.28, 0.014, 0.12], [boothX - 0.1, 0.753, boothZ + 0.19]);
  box("steel", [0.4, 0.055, 0.4], [boothX + 0.05, 0.43, boothZ - 0.14]);
  box("steel", [0.4, 0.39, 0.055], [boothX + 0.05, 0.65, boothZ - 0.32]);
  cylinder("silver", 0.02, 0.28, [boothX + 0.05, 0.26, boothZ - 0.14]);

  assemblyTransform = new THREE.Matrix4();
  // 机箱与防撞柱都在车道外侧，width 始终表示可通行的净宽。
  const hingeX = plan.hinge.x;
  const hingeZ = plan.hinge.z;
  box("concrete", [0.23, 0.04, 0.25], [hingeX, 0.02, hingeZ]);
  box("steel", [0.18, 0.52, 0.2], [hingeX, 0.3, hingeZ]);
  box("panel", [0.19, 0.055, 0.21], [hingeX, 0.585, hingeZ]);
  box("panel", [0.004, 0.39, 0.15], [hingeX - 0.092, 0.295, hingeZ]);
  box("silver", [0.03, 0.008, 0.075], [hingeX, 0.46, hingeZ - 0.104]);

  const bollards: Position[] = [];
  for (const { x, z } of plan.bollards) {
    const p: Position = [x, 0.225, z];
    bollards.push(p);
    cylinder("steel", 0.045, 0.44, p);
    cylinder("silver", 0.075, 0.018, [x, 0.014, z]);
    cylinder("white", 0.047, 0.06, [x, 0.33, z]);
    cylinder("red", 0.047, 0.025, [x, 0.39, z]);
  }

  const meshes: EntranceMesh[] = [];
  for (const [finish, geometries] of buckets) {
    const geometry = mergeGeometries(geometries);
    geometries.forEach((part) => part.dispose());
    if (geometry) {
      if (flipZ) {
        geometry.scale(1, 1, -1);
        // 反射会改变三角形绕序；同步反转索引，使单面金属、墙板仍朝外。
        const indices = geometry.getIndex()!;
        for (let i = 0; i < indices.count; i += 3) {
          const second = indices.getX(i + 1);
          indices.setX(i + 1, indices.getX(i + 2));
          indices.setX(i + 2, second);
        }
        indices.needsUpdate = true;
      }
      meshes.push({ finish, geometry });
    }
  }
  return {
    meshes,
    booth: mirroredPlan.booth,
    sign: {
      position: [boothCenterX, 1.945 * boothScale.y, (boothCenterZ + (z0 - 0.035) * boothScale.z) * zSign] as Position,
      width: 1.42 * boothScale.x, height: 0.23 * boothScale.y,
    },
    hingeX,
    hingeZ: mirroredPlan.hinge.z,
    bollards: bollards.map(([x, y, z]) => [x, y, z * zSign] as Position),
    zSign,
  };
}

function makeSignTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#202a2c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#e3ddc7";
    ctx.fillRect(22, 22, 112, 116);
    ctx.fillStyle = "#202a2c";
    ctx.font = "700 100px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("P", 78, 116);
    ctx.textAlign = "left";
    ctx.fillStyle = "#f0ede2";
    ctx.font = "600 48px sans-serif";
    ctx.fillText("PARKING", 168, 75);
    ctx.fillStyle = "#bdc4bc";
    ctx.font = "400 24px sans-serif";
    ctx.fillText("ENTRY / EXIT", 170, 117);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export default function ParkingEntrance({
  position,
  rotationY = 0,
  width = ENTRANCE_DIMENSIONS.defaultWidth,
  flipZ = false,
  carRigidBodyRef,
  onCollision,
}: ParkingEntranceProps) {
  const { rapier, world } = useRapier();
  const openingWidth = Math.max(ENTRANCE_DIMENSIONS.minWidth, width);
  const model = useMemo(() => makeEntranceModel(openingWidth, flipZ), [openingWidth, flipZ]);
  const signTexture = useMemo(makeSignTexture, []);
  const finishes = useMemo<Record<Finish, THREE.MeshStandardMaterial>>(
    () => ({
      panel: new THREE.MeshStandardMaterial({ color: "#b6b4a5", roughness: 0.7, metalness: 0.42 }),
      steel: new THREE.MeshStandardMaterial({ color: "#303b3b", roughness: 0.44, metalness: 0.78 }),
      glass: new THREE.MeshStandardMaterial({ color: "#49676a", roughness: 0.16, metalness: 0.25, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
      concrete: new THREE.MeshStandardMaterial({ color: "#777970", roughness: 0.96, metalness: 0 }),
      silver: new THREE.MeshStandardMaterial({ color: "#87938e", roughness: 0.47, metalness: 0.82 }),
      red: new THREE.MeshStandardMaterial({ color: "#af382c", roughness: 0.52, metalness: 0.2 }),
      white: new THREE.MeshStandardMaterial({ color: "#d7d8ca", roughness: 0.48, metalness: 0.24 }),
      lamp: new THREE.MeshStandardMaterial({ color: "#f6e4b8", emissive: "#f2d59b", emissiveIntensity: 1.8, toneMapped: false }),
    }),
    [],
  );
  const armRef = useRef<RapierRigidBody>(null);
  const signalRef = useRef<THREE.MeshStandardMaterial>(null);
  const angleRef = useRef(0);
  const holdOpenUntil = useRef(0);
  const angleQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const yawQuaternion = useMemo(
    () => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
    [rotationY],
  );
  const zAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const armLength = openingWidth + 0.12;

  useEffect(() => () => {
    model.meshes.forEach(({ geometry }) => geometry.dispose());
  }, [model]);
  useEffect(() => () => {
    Object.values(finishes).forEach((material) => material.dispose());
    signTexture.dispose();
  }, [finishes, signTexture]);

  // 只有玩家接触设施时回调；岗亭、防撞柱与地面接触不产生罚款。
  const handleContact = (event: CollisionEnterPayload) => {
    const player = carRigidBodyRef.current;
    if (player && event.other.rigidBody?.handle === player.handle) onCollision?.();
  };

  useFrame(({ clock }, delta) => {
    const car = carRigidBodyRef.current;
    // 从试玩切回编辑器时，外部 ref 可能短暂保留上一个物理世界的车辆。
    if (car && world.bodies && world.getRigidBody(car.handle) === car) {
      const p = car.translation();
      const dx = p.x - position[0];
      const dz = p.z - position[2];
      const localX = Math.cos(rotationY) * dx - Math.sin(rotationY) * dz;
      const localZ = Math.sin(rotationY) * dx + Math.cos(rotationY) * dz;
      // 入口两侧提前感应，车未完全通过前不会落杆。
      if (Math.abs(localX) < openingWidth / 2 + 0.35 && Math.abs(localZ) < 4) {
        holdOpenUntil.current = clock.elapsedTime + 3;
      }
    }
    const isOpen = clock.elapsedTime < holdOpenUntil.current;
    const target = isOpen ? Math.PI * 0.475 : 0;
    angleRef.current = THREE.MathUtils.damp(angleRef.current, target, isOpen ? 4 : 1.5, Math.min(delta, 0.1));
    angleQuaternion.setFromAxisAngle(zAxis, angleRef.current).premultiply(yawQuaternion);
    const arm = armRef.current;
    if (arm && world.bodies && world.getRigidBody(arm.handle) === arm) {
      arm.setNextKinematicRotation(angleQuaternion);
    }
    const signal = signalRef.current;
    if (signal) {
      signal.color.set(isOpen ? "#8ba78a" : "#b64635");
      signal.emissive.copy(signal.color);
    }
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]} name="parking-entrance">
      <RigidBody
        type="fixed"
        colliders={false}
        onCollisionEnter={handleContact}
        userData={{ type: "parking-structure", part: "entrance" }}
        activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}
      >
        {model.meshes.map(({ finish, geometry }) => (
          <mesh
            key={finish}
            name={`entrance-${finish}`}
            geometry={geometry}
            material={finishes[finish]}
            castShadow={finish !== "glass" && finish !== "lamp"}
            receiveShadow={finish !== "glass"}
          />
        ))}
        <CuboidCollider
          args={[model.booth.width / 2, model.booth.height / 2, model.booth.depth / 2]}
          position={[model.booth.x, model.booth.height / 2, model.booth.z]}
        />
        <CuboidCollider args={[0.095, 0.3, 0.105]} position={[model.hingeX, 0.3, model.hingeZ]} />
        {model.bollards.map((p, i) => (
          <CuboidCollider key={i} args={[0.047, 0.22, 0.047]} position={p} />
        ))}
        <mesh position={model.sign.position} rotation={[0, flipZ ? 0 : Math.PI, 0]}>
          <planeGeometry args={[model.sign.width, model.sign.height]} />
          <meshStandardMaterial map={signTexture} roughness={0.66} metalness={0.25} />
        </mesh>
        <mesh position={[model.hingeX, 0.51, model.hingeZ - 0.106 * model.zSign]}>
          <boxGeometry args={[0.06, 0.035, 0.008]} />
          <meshStandardMaterial ref={signalRef} color="#b64635" emissive="#b64635" emissiveIntensity={0.7} toneMapped={false} />
        </mesh>
      </RigidBody>

      {/* 整根闸杆和碰撞盒由同一个运动学刚体驱动，抬杆后通道真正让开。 */}
      <RigidBody
        ref={armRef}
        type="kinematicPosition"
        colliders={false}
        position={[model.hingeX, 0.52, model.hingeZ]}
        activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}
        onCollisionEnter={handleContact}
        userData={{ type: "parking-structure", part: "gate-arm" }}
      >
        <mesh position={[armLength / 2, 0, 0]} material={finishes.white} castShadow receiveShadow>
          <boxGeometry args={[armLength, 0.045, 0.035]} />
        </mesh>
        {Array.from({ length: Math.max(1, Math.floor(armLength / 0.28)) }, (_, i) => (
          <mesh key={i} position={[0.14 + i * 0.28, 0, 0]} material={finishes.red} castShadow>
            <boxGeometry args={[0.12, 0.047, 0.038]} />
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]} material={finishes.silver} castShadow>
          <cylinderGeometry args={[0.06, 0.06, 0.07, 16]} />
        </mesh>
        <CuboidCollider args={[armLength / 2, 0.025, 0.02]} position={[armLength / 2, 0, 0]} />
      </RigidBody>
    </group>
  );
}
