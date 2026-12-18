/**
 * ParkingLevel.tsx —— 停车场关卡 3D 部分
 *
 * - 从 gameLevels 读当前关配置，用 expandParkingLayoutToSpots 得到每个车位位置
 * - 画地面、车位线、停放车辆、墙体；用 useFrame 做「停进空位」判定
 * - 停车成功条件（见下方 useFrame）：车速足够低 + 玩家车碰撞盒底面四角全部落在
 *   目标空位的矩形框内（spotWidth × spotDepth，与画白线一致）；不再用「离中心距离」判定
 * - 具体数值、注释以 src/config/gameLevels.ts 为准；改关卡优先改那边
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useFrame } from "@react-three/fiber";
import {
  RigidBody,
  CuboidCollider,
  ConvexHullCollider,
  type RapierRigidBody,
  type CollisionEnterPayload,
} from "@react-three/rapier";
import { Text, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { FloatingBonusStar } from "./parking/FloatingBonusStar";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  GAME_LEVELS,
  isScenicLot,
  expandParkingLayoutToSpots,
  PARKING_SPOT_DEPTH,
  type ParkingSpotDef,
  type PropObstacleConfig,
  type PropObstacleKind,
  type GameLevel,
} from "../config/gameLevels";
import { getVehicleConfig } from "../config/vehicles";
import type { CoastCar, CoastTraffic } from "../config/coastTraffic";
import type { DesertStar } from "../config/desertStar";
import CoastCarBody from "./parking/coast/CoastCarBody";
import { useDrivingEnvironment } from "../config/drivingEnvironment";
import { wallMaterial } from "./parking/concreteMaterials";
import DistrictLot from "./parking/DistrictLot";
import type { Barrier } from "../config/parkingCollision";
import { carCornersFullyInsideSpot } from "./parking/parkingFit";
import { PASSENGER_CAR_PACK, getParkedCarMaterial } from "./parking/parkedCarMaterials";
import { parkedCarContact } from "./parking/parkedCarContact";
import { parkedCarHullPoints, parkedCarShadow, transformParkedCarHullPoints } from "./parking/parkedCarCollider";
import ParkingFence from "./parking/ParkingFence";
import ParkingFacility from "./parking/ParkingFacility";
import ParkingCarport from "./parking/ParkingCarport";
import BezierRoad from "./parking/BezierRoad";
import TrafficCone from "./parking/TrafficCone";
import {
  applyParkingAsphaltUVs,
  getParkingAsphaltMaterial,
  getParkingPaintMaterial,
  updateParkingRain,
} from "./parking/parkingAsphalt";

/** 共享几何体与材质，减少大量车位/障碍车/墙体的重复显存分配与状态切换 */
const UNIT_BOX_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const SPOT_TARGET_DASH_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#d8ff82",
  emissive: "#8bff21",
  // 让绿线跨过泛光的亮度阈值，保留每段虚线的轮廓。
  emissiveIntensity: 1.95,
  roughness: 0.4,
  toneMapped: false,
});
const SPOT_WHEEL_STOP_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#938e83",
  roughness: 0.92,
  metalness: 0.02,
});
const PROP_HIT_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#ff2200",
  emissive: "#ff0000",
  emissiveIntensity: 1.2,
  roughness: 0.6,
});

// =================================================================
// --- 车辆配置---
// =================================================================
const PASSENGER_CAR_MODELS = [
  "sedan", "suv", "hatchback", "wagon", "compact",
  "minivan", "sport", "offroad", "coupe", "pickup",
];
const PASSENGER_CAR_SCALE = 0.5; // 素材以米计，项目使用约半比例的车辆。
const PARKED_CAR_NEUTRAL_PAINTS = ["#bcbcb8", "#272a2e", "#84888b", "#cecac1", "#54565a", "#a8a49b", "#42474b"];
const PARKED_CAR_DARK_RED_PAINT = "#793b33";

// =================================================================
// --- Props ---
// =================================================================
interface ParkingLevelProps {
  movingStar?: DesertStar | null;
  coastTraffic?: CoastTraffic | null;
  currentModel?: string;
  carRigidBodyRef: React.RefObject<RapierRigidBody | null>;
  wheelSpeedRef: React.RefObject<number>;
  levelIndex: number; // 改为必填，用于回调
  onExitGame: () => void;
  onParked: (levelIdx: number) => void; // ← 改为接收关卡索引
  onInitTarget: (id: string) => void; // ← 新增：告知 App 目标车位 ID
  /** 自定义试玩时直接传入关卡；不写仍按 levelIndex 读取官方关卡 */
  levelConfigOverride?: GameLevel;
  /** 开启后只有停进绿色目标车位才算成功 */
  fixedZones?: readonly Barrier[];
  hitWall?: number | null;
  onWallHit?: (index: number) => void;
  targetOnly?: boolean;
  onCollectBonusStar?: () => void;
}

// =================================================================
// --- 车位线 ---
// =================================================================
// 预先把局部坐标烘到关卡空间，保留白漆着色器的世界坐标磨损和雨水采样。
// 白线、挡轮条和目标虚线按材质各合并一次，编号和透明光晕单独绘制。
function buildSpotLines(level: GameLevel, spots: ParkingSpotDef[], targets: ReadonlySet<number>) {
  const paint: THREE.BufferGeometry[] = [], stops: THREE.BufferGeometry[] = [], dashes: THREE.BufferGeometry[] = [];
  const numbered = !isScenicLot(level);
  const extras: React.ReactNode[] = [];
  const pose = new THREE.Matrix4();
  const rotation = new THREE.Euler();
  function box(batch: THREE.BufferGeometry[], x: number, y: number, z: number, w: number, h: number, d: number) {
    batch.push(new THREE.BoxGeometry(w,h,d).translate(x,y,z).applyMatrix4(pose));
  }
  spots.forEach((spot, index) => {
    const width = spot.spotWidth ?? level.spotWidth;
    const depth = spot.spotDepth ?? level.spotDepth ?? PARKING_SPOT_DEPTH;
    const target = targets.has(index);
    pose.makeRotationFromEuler(rotation.set(...spot.rotation)).setPosition(...spot.position);
    for (const side of [-1,1]) box(paint,side*width/2,.0005,0,.052,.001,depth);
    if (numbered) {
      box(paint,0,.0005,depth/2,width+.1,.001,.052);
      extras.push(<group key={`label-${spot.id}`} position={spot.position} rotation={spot.rotation}>
        <Text position={[0,.015,depth/2-.42]} rotation={[-Math.PI/2,0,0]} fontSize={.45}
          color={target ? "#a6ff6a" : "#dedbd2"}>{spot.id}</Text>
      </group>);
    }
    if (level.theme !== "garage" && level.theme !== "carrier" && level.theme !== "desert"
      && (!level.theme || !level.silentEmptySpots?.includes(spot.id))) {
      box(stops,0,.03,-depth/2+.2,width-.4,.06,.08);
    }
    if (!target) return;
    const hw = Math.max(.2,width/2-.11), hd = Math.max(.4,depth/2-.11);
    const corner = Math.min(.28, hw*.45);
    const dash = (x: number, z: number, w: number, d: number) => box(dashes,x,.005,z,w,.006,d);
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      dash(sx*(hw-corner/2),sz*hd,corner,.069);
      dash(sx*hw,sz*(hd-corner/2),.069,corner);
    }
    for (const alongZ of [true,false]) {
      const length = 2*(alongZ ? hd : hw);
      const count = Math.max(alongZ ? 2 : 1, Math.round((length-corner*2.4)/(alongZ ? .44 : .4)));
      const span = length-corner*2.2;
      const dashLength = Math.max(.14,span/count*.56);
      for (let i=0; i<count; i++) {
        const offset = span*((i+.5)/count-.5);
        for (const side of [-1,1]) {
          if (alongZ) dash(side*hw,offset,.069,dashLength);
          else dash(offset,side*hd,dashLength,.069);
        }
      }
    }
    extras.push(<group key={`glow-${spot.id}`} position={spot.position} rotation={spot.rotation}>
      <mesh rotation-x={-Math.PI/2} position-y={.004}>
        <planeGeometry args={[2*hw+.48,2*hd+.48]} />
        <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending}
          uniforms={{ halfSize: { value: new THREE.Vector2(hw, hd) } }}
          vertexShader={`
            varying vec2 p;
            void main() {
              p = position.xy;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }
          `}
          fragmentShader={`
            varying vec2 p;
            uniform vec2 halfSize;
            void main() {
              vec2 q = abs(p) - halfSize;
              float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
              gl_FragColor = vec4(.48, 1., .075, .16 * exp(-abs(d) * 20.));
            }
          `}
        />
      </mesh>
    </group>);
  });
  function merge(parts: THREE.BufferGeometry[]) {
    return parts.length ? mergeGeometries(parts) : null;
  }
  return { paint: merge(paint), stops: merge(stops), dashes: merge(dashes), extras };
}

const ParkingSpotLines = React.memo(function ParkingSpotLines({ level, spots, targets }: {
  level: GameLevel; spots: ParkingSpotDef[]; targets: ReadonlySet<number>;
}) {
  const { paint, stops, dashes, extras } = useMemo(
    () => buildSpotLines(level, spots, targets), [level, spots, targets],
  );
  useEffect(() => () => {
    paint?.dispose();
    stops?.dispose();
    dashes?.dispose();
  }, [paint, stops, dashes]);
  return <>
    {paint && <mesh geometry={paint} material={getParkingPaintMaterial("spot")} receiveShadow dispose={null} />}
    {stops && <mesh geometry={stops} material={SPOT_WHEEL_STOP_MATERIAL} castShadow receiveShadow dispose={null} />}
    {dashes && <mesh geometry={dashes} material={SPOT_TARGET_DASH_MATERIAL} dispose={null} />}
    {extras}
  </>;
});

// =================================================================
// --- 墙体障碍物（保留动态物理碰撞推挤反馈）---
// =================================================================
// 动态障碍车落地、彼此接触和撞到护栏都不能给玩家记一次碰撞。
function touchesPlayer(event: CollisionEnterPayload) {
  return (event.other.rigidBody?.userData as { type?: string } | undefined)?.type === "player-car";
}

const Wall = ({
  position,
  args,
  hit,
  rotation = [0, 0, 0],
  fixed,
  onCollision,
}: {
  position: [number, number, number];
  args: [number, number, number];
  hit: boolean;
  rotation?: [number, number, number];
  fixed: boolean;
  onCollision: () => void;
}) => {
  return (
    <RigidBody
      type={fixed ? "fixed" : "dynamic"}
      colliders={false}
      userData={fixed ? { type: "parking-structure", part: "wall" } : undefined}
      position={position}
      rotation={rotation}
      onCollisionEnter={event => { if (touchesPlayer(event)) onCollision(); }}
      friction={1}
      restitution={0.2}
      mass={5000} // 极大质量，撞击时有轻微阻力反馈
      linearDamping={0.9}
      angularDamping={0.9}
    >
      <mesh
        scale={args}
        geometry={UNIT_BOX_GEOMETRY}
        material={hit ? PROP_HIT_MATERIAL : wallMaterial}
        castShadow
        receiveShadow
      />
      <CuboidCollider args={[args[0] / 2, args[1] / 2, args[2] / 2]} />
    </RigidBody>
  );
};

// =================================================================
// --- 关卡配置的道具障碍（程序化雪糕筒 / 电瓶车等）---
// =================================================================
const SCOOTER_MODEL_PATH = "./models/dianpingche.glb";

/** Rapier CuboidCollider 半尺寸默认值；可在 gameLevels 里按项覆盖 colliderHalfExtents */
const PROP_DEFAULT_COLLIDER: Record<
  Exclude<PropObstacleKind, "lixiangbaimo">,
  [number, number, number]
> = {
  xuegaotong: [0.14, 0.16, 0.14],
  dianpingche: [0.12, 0.28, 0.4],
};

const PROP_DEFAULT_MASS: Record<PropObstacleKind, number> = {
  xuegaotong: 12,
  dianpingche: 75,
  lixiangbaimo: 900,
};

/** 与 CuboidCollider 同尺寸同位置的线框，调完 gameLevels 里 collider 后改为 false */
const DEBUG_PROP_COLLIDERS = false;

function propDebugWireframeColor(kind: PropObstacleKind): string {
  if (kind === "xuegaotong") return "#00e5ff";
  if (kind === "dianpingche") return "#e040fb";
  if (kind === "lixiangbaimo") return "#ffea00";
  return "#ffea00";
}

function ScooterVisual() {
  const { scene } = useGLTF(SCOOTER_MODEL_PATH);
  const visual = useMemo(() => {
    const root = scene.clone(true);
    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return root;
  }, [scene]);
  return <primitive object={visual} />;
}

function PropObstacleBody({ config, half, hull, children, parkingSpot = false }: {
  config: PropObstacleConfig;
  half: [number, number, number];
  /** 传入时用贴合车身轮廓的凸包代替长方体碰撞盒；顶点需已烘焙缩放和朝向。 */
  hull?: Float32Array;
  children: React.ReactNode;
  parkingSpot?: boolean;
}) {
  const visualRef = useRef<THREE.Group>(null);
  const meshMaterialsRef = useRef<
    Array<{ mesh: THREE.Mesh; original: THREE.Material | THREE.Material[] }>
  >([]);
  const resetTimerRef = useRef<number | null>(null);
  const scale = config.scale ?? 1;
  const rotation = config.rotation ?? [0, 0, 0];
  const mass = config.mass ?? PROP_DEFAULT_MASS[config.kind];
  const colliderPos: [number, number, number] = config.colliderPosition ?? [
    0,
    hull ? 0 : half[1],
    0,
  ];

  useEffect(() => {
    const entries: Array<{
      mesh: THREE.Mesh;
      original: THREE.Material | THREE.Material[];
    }> = [];
    visualRef.current?.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (!mesh.userData.contactShadow && !mesh.userData.shadowProxy) entries.push({ mesh, original: mesh.material });
      }
    });
    meshMaterialsRef.current = entries;

    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      entries.forEach(({ mesh, original }) => {
        mesh.material = original;
      });
    };
  }, [children]);

  const handleCollision = useCallback((event: CollisionEnterPayload) => {
    if (!touchesPlayer(event)) return;
    // 碰撞计分统一由 GameCar 处理，道具侧只负责闪红。
    // 仅临时切换当前道具实例的材质，避免污染同款共享材质导致全场同款一起变红
    meshMaterialsRef.current.forEach(({ mesh }) => {
      mesh.material = PROP_HIT_MATERIAL;
    });

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      meshMaterialsRef.current.forEach(({ mesh, original }) => {
        mesh.material = original;
      });
      resetTimerRef.current = null;
    }, 400);
  }, []);

  return (
    <RigidBody
      type="dynamic"
      position={config.position}
      userData={{ part: config.kind }}
      rotation={rotation}
      colliders={false}
      mass={mass}
      linearDamping={parkingSpot ? 0.8 : 0.82}
      angularDamping={parkingSpot ? 0.8 : 0.82}
      friction={parkingSpot ? 0.5 : 0.9}
      restitution={parkingSpot ? 0 : 0.08}
      onCollisionEnter={handleCollision}
    >
      {hull
        ? <ConvexHullCollider args={[hull]} position={colliderPos} />
        : <CuboidCollider args={half} position={colliderPos} />}
      {DEBUG_PROP_COLLIDERS && !hull && (
        <mesh position={colliderPos} raycast={() => null}>
          <boxGeometry args={[half[0] * 2, half[1] * 2, half[2] * 2]} />
          <meshBasicMaterial
            color={propDebugWireframeColor(config.kind)}
            wireframe
            transparent
            opacity={0.9}
            depthTest
          />
        </mesh>
      )}
      <group ref={visualRef} scale={scale} dispose={null}>
        {children}
      </group>
    </RigidBody>
  );
}

function PassengerCarObstacle({
  config, model = "sedan", paintColor = PARKED_CAR_NEUTRAL_PAINTS[2], spotSize, departure,
}: {
  departure?: CoastCar;
  config: PropObstacleConfig;
  model?: string;
  paintColor?: string;
  spotSize?: { width: number; depth: number };
}) {
  const { scene } = useGLTF(PASSENGER_CAR_PACK, "./draco/");
  // 车位的车头默认朝 -Z。旧存档中手动放置的车沿 X 轴摆放。
  const heading = spotSize ? Math.PI : Math.PI / 2;
  const car = useMemo(() => {
    const source = scene.getObjectByName(model);
    if (!source) throw new Error(`Passenger car node missing: ${model}`);
    const clone = source.clone(true);
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = Array.isArray(child.material)
          ? child.material.map((material) => getParkedCarMaterial(material, paintColor))
          : getParkedCarMaterial(child.material, paintColor);
        child.castShadow = false;
        child.receiveShadow = true;
      }
    });
    const visual = new THREE.Group();
    visual.rotation.y = heading;
    visual.add(clone);
    const size = new THREE.Box3().setFromObject(visual).getSize(new THREE.Vector3());
    // 车身收窄处和圆角不再被整块长方体包住，按每款车实际网格生成凸包。
    const hull = parkedCarHullPoints(source);
    clone.add(parkedCarShadow(source));
    // 先测量车身，再加接触阴影，以免改变车位缩放和碰撞盒。
    visual.add(parkedCarContact(source));
    return { visual, size, hull };
  }, [scene, model, paintColor, heading]);

  // 特别窄的自定义车位也能放下车辆，模型和碰撞盒始终使用同一比例。
  const scale = spotSize
    ? Math.min(PASSENGER_CAR_SCALE, spotSize.width * 0.94 / car.size.x, spotSize.depth * 0.94 / car.size.z)
    : PASSENGER_CAR_SCALE * (config.scale ?? 1);
  const half: [number, number, number] = [car.size.x * scale / 2, car.size.y * scale / 2, car.size.z * scale / 2];
  const hull = useMemo(
    () => transformParkedCarHullPoints(car.hull, scale, heading),
    [car.hull, scale, heading],
  );
  const visual = useMemo(() => <primitive object={car.visual} />, [car]);
  if (departure) {
    return <CoastCarBody car={departure} visual={car.visual} scale={scale} hull={hull} />;
  }
  return (
    <PropObstacleBody config={{ ...config, scale }} half={config.colliderHalfExtents ?? half}
      hull={config.colliderHalfExtents ? undefined : hull}
      parkingSpot={Boolean(spotSize)}>
      {visual}
    </PropObstacleBody>
  );
}

const CONE_VISUAL = <TrafficCone />;
const SCOOTER_VISUAL = <ScooterVisual />;

function PropObstacleItem({ config }: {
  config: PropObstacleConfig;
}) {
  if (config.kind === "lixiangbaimo") {
    return <PassengerCarObstacle config={config} />;
  }
  return <PropObstacleBody config={config}
    half={config.colliderHalfExtents ?? PROP_DEFAULT_COLLIDER[config.kind]}>
    {config.kind === "xuegaotong" ? CONE_VISUAL : SCOOTER_VISUAL}
  </PropObstacleBody>;
}

// =================================================================
// --- 游戏模式地面：原生程序化风化沥青，与曲线路面共享材质和世界纹理尺度 ---
// =================================================================
const PARKING_GROUND_Y = 0;
const PARKING_GROUND_HALF_THICKNESS = 0.05;

function ParkingGroundTexturedMesh({ theme }: { theme?: GameLevel["theme"] }) {
  const rain = useDrivingEnvironment((state) => state.rain);
  useFrame(({ clock }) => updateParkingRain(rain, clock.elapsedTime), -1);
  const span = theme === "roof" ? 23.16 : theme === "coast" ? 23.1 : theme === "desert" ? 23.4 : 100;
  const geometry = useMemo(() => applyParkingAsphaltUVs(
    new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2),
  ), [span]);
  const material = useMemo(() => getParkingAsphaltMaterial(theme === "desert", theme === "roof"), [theme]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh
      receiveShadow
      position={[0, PARKING_GROUND_Y, 0]}
      geometry={geometry}
      material={material}
      dispose={null}
    />
  );
}

function ParkingGround({ theme }: { theme?: GameLevel["theme"] }) {
  return (
    <RigidBody
      type="fixed"
      friction={2}
      restitution={0.1}
      userData={{ type: "ground" }}
    >
      {theme !== "carrier" && theme !== "garage" && theme !== "iceland" && <ParkingGroundTexturedMesh theme={theme} />}
      {/* 沥青表面与碰撞盒顶面齐平，让道具底部贴紧可见地面。 */}
      <CuboidCollider args={[50, PARKING_GROUND_HALF_THICKNESS, theme === "carrier" ? 76 : 50]}
        position={[0, PARKING_GROUND_Y - PARKING_GROUND_HALF_THICKNESS, 0]} />
    </RigidBody>
  );
}

// =================================================================
// --- 主关卡组件 ---
// =================================================================
const ParkingLevel: React.FC<ParkingLevelProps> = ({
  movingStar,
  coastTraffic,
  currentModel = "xiaomi su7-action3",
  carRigidBodyRef,
  wheelSpeedRef,
  levelIndex,
  onParked,
  onInitTarget,
  levelConfigOverride,
  fixedZones,
  hitWall,
  onWallHit,
  targetOnly = false,
  onCollectBonusStar,
}) => {
  // 与当前车型的碰撞代理使用同一套底面尺寸。
  const carFootprintLocal = useMemo(() => {
    const { centerX: cx, halfLength: hx, halfWidth: hz } =
      getVehicleConfig(currentModel).footprint;
    return [
      new THREE.Vector3(cx - hx, 0, -hz),
      new THREE.Vector3(cx + hx, 0, -hz),
      new THREE.Vector3(cx + hx, 0, hz),
      new THREE.Vector3(cx - hx, 0, hz),
    ];
  }, [currentModel]);
  const levelConfig =
    levelConfigOverride ??
    GAME_LEVELS[Math.min(levelIndex, GAME_LEVELS.length - 1)];
  const lastParkingCheckAt = useRef(0);
  // 矩形停车判定：复用四元数/向量，避免 useFrame 里每帧分配
  const carQuatRef = useRef(new THREE.Quaternion());
  const carTransRef = useRef(new THREE.Vector3());
  const carCornersWorldRef = useRef([
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const invSpotQuatRef = useRef(new THREE.Quaternion());
  const parkingDeltaRef = useRef(new THREE.Vector3());

  // 关键：锁定组件实例对应的关卡索引，防止在切换关卡时的最后一帧触发错误的回调
  const currentInstanceLevel = useRef(levelIndex);
  useEffect(() => {
    currentInstanceLevel.current = levelIndex;
  }, [levelIndex]);

  // parkingLayout 展开成扁平车位列表；
  // 1) targetSpots/emptySpotsCount -> 带绿色提示的空位
  // 2) silentEmptySpots -> 额外空位（无绿色提示）
  const { parkingSpots, targetEmptySpotIndices, parkedPaintBySpotIndex } =
    useMemo(() => {
      const spots = expandParkingLayoutToSpots(levelConfig);

      // 绿色目标空位：根据 targetSpots 和 emptySpotsCount 选择
      const targetChosenIndices = new Set<number>();
      const count = Math.min(levelConfig.emptySpotsCount, spots.length);

      // 1. 先尝试从指定的 targetSpots 中选
      if (levelConfig.targetSpots && levelConfig.targetSpots.length > 0) {
        const availableTargetIds = [...levelConfig.targetSpots];
        // 仅随机抽取部分目标时洗牌。多个目标全开放时，HUD 顺序保持一致。
        for (let i = availableTargetIds.length - 1; count < availableTargetIds.length && i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [availableTargetIds[i], availableTargetIds[j]] = [
            availableTargetIds[j],
            availableTargetIds[i],
          ];
        }

        for (const id of availableTargetIds) {
          if (targetChosenIndices.size >= count) break;
          const idx = spots.findIndex((s) => s.id === id);
          if (idx !== -1) targetChosenIndices.add(idx);
        }
      }

      // 2. 如果数量还不够，从所有车位中随机补齐
      while (targetChosenIndices.size < count) {
        const randomIdx = Math.floor(Math.random() * spots.length);
        targetChosenIndices.add(randomIdx);
      }

      // 无提示额外空位：按 ID 精确指定，不显示绿色
      const silentChosenIndices = new Set<number>();
      for (const id of levelConfig.silentEmptySpots ?? []) {
        const idx = spots.findIndex((s) => s.id === id);
        if (idx !== -1) {
          silentChosenIndices.add(idx);
        }
      }

      const emptyIndices = new Set([...targetChosenIndices, ...silentChosenIndices]);
      const occupiedIndices = spots.flatMap((_, index) => emptyIndices.has(index) ? [] : [index]);
      // 车少时都用中性色。车多时只给一个实际会停车的车位分配暗红。
      const darkRedSpotIndex = occupiedIndices.length >= 5
        ? occupiedIndices.slice(3).find((index) => PASSENGER_CAR_MODELS[index % PASSENGER_CAR_MODELS.length] !== "suv")
        : undefined;
      const parkedPaintBySpotIndex = new Map(occupiedIndices.map((index, occupiedIndex) => [
        index,
        index === darkRedSpotIndex
          ? PARKED_CAR_DARK_RED_PAINT
          : PARKED_CAR_NEUTRAL_PAINTS[occupiedIndex % PARKED_CAR_NEUTRAL_PAINTS.length],
      ]));

      return {
        parkingSpots: spots,
        targetEmptySpotIndices: targetChosenIndices,
        parkedPaintBySpotIndex,
      };
    }, [levelConfig]);

  // 初始化时通知 App 目标车位 (支持多个 ID)
  useEffect(() => {
    const ids = Array.from(targetEmptySpotIndices)
      .map((idx) => parkingSpots[idx]?.id)
      .filter(Boolean)
      .join(", ");
    if (ids) {
      onInitTarget(ids);
    }
  }, [parkingSpots, targetEmptySpotIndices, onInitTarget]);

  // 停稳后只检查候选车位，避免每次停车检测都重新筛选列表。
  const candidateSpots = useMemo(() => targetOnly
    ? parkingSpots.filter((_, index) => targetEmptySpotIndices.has(index))
    : parkingSpots, [parkingSpots, targetEmptySpotIndices, targetOnly]);

  // 只检查停稳后的车身四角，不限制车头朝向和驶入挡位。
  useFrame((state) => {
    if (!carRigidBodyRef.current) return;
    const speed = Math.abs(wheelSpeedRef?.current ?? 0);
    // 车还在动：不算停稳，不触发成功
    if (speed >= 0.001) return;

    const elapsed = state.clock.elapsedTime;
    // 降低检测频率，避免同一时间段内重复触发 onParked
    if (elapsed - lastParkingCheckAt.current < 0.1) return;
    lastParkingCheckAt.current = elapsed;

    const rb = carRigidBodyRef.current;
    const t = rb.translation();
    if (Math.abs(t.y - levelConfig.initialPos[1]) > .01) return;
    const rq = rb.rotation();
    carQuatRef.current.set(rq.x, rq.y, rq.z, rq.w);
    carTransRef.current.set(t.x, t.y, t.z);

    // 把刚体局部下的四角变换到世界坐标：world = R * local + T
    const corners = carCornersWorldRef.current;
    for (let i = 0; i < 4; i++) {
      corners[i]
        .copy(carFootprintLocal[i])
        .applyQuaternion(carQuatRef.current)
        .add(carTransRef.current);
    }

    for (const spot of candidateSpots) {
      if (!spot) continue;
      const sw = spot.spotWidth ?? levelConfig.spotWidth;
      const sd = spot.spotDepth ?? levelConfig.spotDepth ?? PARKING_SPOT_DEPTH;
      if (
        carCornersFullyInsideSpot(
          corners,
          spot.position,
          spot.rotation,
          sw,
          sd,
          invSpotQuatRef.current,
          parkingDeltaRef.current,
        )
      ) {
        // 四角均落入矩形框 → 本关停车成功
        onParked(currentInstanceLevel.current);
        break;
      }
    }
  });

  return (
    <group>
      {/* 地面：游戏模式 PBR 贴图大平面 */}
      <ParkingGround theme={levelConfig.theme} />
      {fixedZones && (
        <RigidBody type="fixed" colliders={false} userData={{type: "parking-structure", part: "wall"}}>
          {fixedZones.map(([left, right, back, front, height = .7], i) =>
            <CuboidCollider key={i} position={[(left+right)/2, height/2, (back+front)/2]}
              args={[(right-left)/2, height/2, (front-back)/2]} />
          )}
        </RigidBody>
      )}
      {levelConfig.districtLot && <DistrictLot />}

      {/* 贝塞尔道路首尾开放，两侧抬高路沿通过固定碰撞体限制横向驶入。 */}
      {(levelConfig.roads ?? []).map((road, index) => (
        <BezierRoad key={`road-${index}`} road={road} />
      ))}

      {/* 车位 + 障碍车 */}
      <ParkingSpotLines level={levelConfig} spots={parkingSpots} targets={targetEmptySpotIndices} />
      {parkingSpots.map((spot, index) => {
        const paintColor = parkedPaintBySpotIndex.get(index);
        const width = spot.spotWidth ?? levelConfig.spotWidth;
        const depth = spot.spotDepth ?? levelConfig.spotDepth ?? PARKING_SPOT_DEPTH;
        if (!paintColor) return null;
        return (
          <PassengerCarObstacle
            key={spot.id}
            departure={spot.id === "E-1" ? coastTraffic?.lead : spot.id === "P-12" ? coastTraffic?.follow : undefined}
            config={{ kind: "lixiangbaimo", position: spot.position, rotation: spot.rotation, mass: 1200 }}
            model={(levelConfig.theme === "iceland" && (spot.id === "A-1" || spot.id === "A-6")) ||
              (levelConfig.districtLot && spot.id === "C-4") ||
              (levelConfig.theme === "roof" && spot.id === "TL-1") ||
              (levelConfig.theme === "garage" && spot.id === "A-5") ? "pickup"
              : levelConfig.theme === "roof" && spot.id === "R-2" ? "minivan"
              : PASSENGER_CAR_MODELS[index % PASSENGER_CAR_MODELS.length]}
            paintColor={levelConfig.districtLot && spot.id === "A-3" ? PARKED_CAR_DARK_RED_PAINT : paintColor}
            spotSize={{ width, depth }}
          />
        );
      })}

      {/* 外围始终闭合；可编辑设施只由关卡配置决定，不给外围自动开口。 */}
      {levelConfig.boundary && <ParkingFence boundary={levelConfig.boundary} rails={levelConfig.theme === "coast" ? "steel" : levelConfig.theme === "desert"} />}
      {(levelConfig.facilities ?? []).map((facility, index) => (
        <ParkingFacility key={`facility-${index}`} config={facility}
          rails={levelConfig.theme === "coast" ? "coast" : levelConfig.theme === "desert"} carRigidBodyRef={carRigidBodyRef} />
      ))}
      {(levelConfig.carports ?? []).map((carport, index) => (
        <ParkingCarport key={`carport-${index}`} {...carport} />
      ))}
      {levelConfig.walls.map((wall, idx) => (
        <Wall
          fixed={!!levelConfig.theme && levelConfig.theme !== "city"}
          key={`wall-${idx}`}
          hit={hitWall === idx}
          position={wall.position}
          args={wall.args}
          rotation={wall.rotation}
          onCollision={() => onWallHit?.(idx)}
        />
      ))}

      {(levelConfig.propObstacles ?? []).map((prop, idx) => (
        <PropObstacleItem
          key={`prop-${levelConfig.id}-${idx}-${prop.kind}`}
          config={prop}
        />
      ))}

      {levelConfig.bonusStarPos && onCollectBonusStar && (
        <FloatingBonusStar
          movingStar={movingStar}
          position={levelConfig.bonusStarPos}
          carRigidBodyRef={carRigidBodyRef}
          onCollect={onCollectBonusStar}
        />
      )}
    </group>
  );
};

export default ParkingLevel;
