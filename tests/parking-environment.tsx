/// <reference types="vite/client" />

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Box3, PerspectiveCamera, Vector3 } from "three";
import { CameraControls, type CameraControlsImpl } from "@react-three/drei";
import { Physics, type RapierRigidBody } from "@react-three/rapier";
import GameCar from "../src/components/GameCar";
import ParkingLevel from "../src/components/ParkingLevel";
import ParkingStreetlamp from "../src/components/parking/ParkingStreetlamp";
import { Lights } from "../src/components/Lights";
import { GAME_LEVELS, type GameLevel } from "../src/config/gameLevels";

// 独立测试保留原来的双排车场，便于对比车棚下和露天车位。
const CARPORT_TEST_LEVEL: GameLevel = {
  ...GAME_LEVELS[0],
  districtLot: false,
  facilities: [],
  silentEmptySpots: [],
  initialPos: [0, 0, 10],
  initialRotY: Math.PI,
  spotWidth: 1.8,
  targetSpots: ["A-2", "B-3"],
  emptySpotsCount: 2,
  boundary: { size: 40 },
  carports: [{ position: [0, 0, -3.7], width: 7.2, depth: 3.4, height: 2.25 }],
  walls: [
    { position: [0, .5, -6], args: [8, 1, .2] },
    { position: [0, .5, 6], args: [8, 1, .2] },
  ],
  parkingLayout: [
    { kind: "yipai", idPrefix: "A", anchor: [0, 0, -3.7], count: 4, rotationY: 0 },
    { kind: "yipai", idPrefix: "B", anchor: [0, 0, 3.7], count: 4, rotationY: Math.PI },
  ],
  propObstacles: [{ kind: "dianpingche", position: [-2.2, 0, 0], rotation: [0, .4, 0] }],
};

type Position = [number, number, number];
type View = "all" | "fence" | "entrance" | "carport" | "materials" | "parkedCars" | "streetlamp";
type Drive = "idle" | "fence" | "entrance";

const VIEWPOINTS: Record<View, { label: string; eye: Position; target: Position }> = {
  all: { label: "全景", eye: [30, 25, 34], target: [0, 0, 0] },
  fence: { label: "围栏近景", eye: [14.3, 3, 7.5], target: [20.06, 0.9, 0] },
  entrance: { label: "入口近景", eye: [4.2, 3.7, 5.7], target: [-0.55, 0.95, 10.9] },
  carport: { label: "车棚近景", eye: [8.2, 4.4, 3.6], target: [0, 1.0, -3.7] },
  materials: { label: "沥青与路障", eye: [2.7, 1.9, 12.8], target: [-1.6, 0.15, 14.8] },
  parkedCars: { label: "停放车辆", eye: [5, 4, -1], target: [0, 0.4, 3] },
  streetlamp: { label: "路灯近景", eye: [6.7, 3.5, 21.5], target: [3.3, 1.6, 15.2] },
};

const STOPPED_KEYS = { w: false, a: false, s: false, d: false, space: false };

function ViewControls({ view }: { view: View }) {
  const controls = useRef<CameraControlsImpl>(null);
  const size = useThree((state) => state.size);
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || !controls.current) return;
    const { eye, target } = VIEWPOINTS[view];
    const bounds: Record<View, [Position, Position]> = {
      all: [[-21, 0, -21], [21, 3.5, 22]],
      fence: [[19.9, 0, -4], [20.2, 1.75, 4]],
      entrance: [[-2.5, 0, 10.2], [1.3, 2.6, 13.2]],
      carport: [[-4.2, 0, -5.9], [4.2, 2.7, -1.5]],
      materials: [[-3.3, 0, 13.5], [-0.15, 0.55, 16.1]],
      parkedCars: [[-3.5, 0, -0.6], [3.5, 1.1, 5.2]],
      streetlamp: [[2.05, 0, 14.55], [4.55, 3.45, 15.85]],
    };
    const box = new Box3(new Vector3(...bounds[view][0]), new Vector3(...bounds[view][1]));
    // 入口近景同时框住停在闸杆前的真实车型，用车身直接核对设施比例。
    if (view === "entrance") box.union(new Box3(new Vector3(-0.7, 0, 8.15), new Vector3(0.7, 1.15, 11.2)));
    const look = new Vector3(...target);
    const back = new Vector3(...eye).sub(look).normalize();
    const right = new Vector3().crossVectors(camera.up, back).normalize();
    const up = new Vector3().crossVectors(back, right).normalize();
    const tanVertical = Math.tan(camera.fov * Math.PI / 360);
    const tanHorizontal = tanVertical * Math.max(0.1, size.width / Math.max(1, size.height));
    let distance = 1.5;
    // 沿预设斜视方向后退来适配长宽比；fitToBox 会把视角吸附到主轴。
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const corner = new Vector3(x, y, z).sub(look);
          const depth = corner.dot(back);
          distance = Math.max(distance, depth + Math.abs(corner.dot(right)) / tanHorizontal * 1.12,
            depth + Math.abs(corner.dot(up)) / tanVertical * 1.12);
        }
      }
    }
    const fittedEye = look.clone().addScaledVector(back, distance);
    void controls.current.setLookAt(...fittedEye.toArray(), ...target, false);
  }, [view, size.width, size.height, camera]);
  return <CameraControls ref={controls} makeDefault minDistance={1.5} maxDistance={260}
    minPolarAngle={0.08} maxPolarAngle={Math.PI / 2 - 0.02} />;
}

function Telemetry({
  bodyRef,
  speedRef,
  onSample,
  onReady,
}: {
  bodyRef: React.RefObject<RapierRigidBody | null>;
  speedRef: React.RefObject<number>;
  onSample: (p: Position, speed: number) => void;
  onReady: () => void;
}) {
  const lastSample = useRef(-1);
  useEffect(onReady, [onReady]);
  useFrame(({ clock }) => {
    if (!bodyRef.current || clock.elapsedTime - lastSample.current < 0.1) return;
    lastSample.current = clock.elapsedTime;
    const p = bodyRef.current.translation();
    onSample([p.x, p.y, p.z], speedRef.current);
  });
  return null;
}

/** 开发验收入口：使用实际关卡、车辆、光照和物理；不依赖产品 HUD。 */
export function ParkingEnvironmentPreview() {
  const carRef = useRef<RapierRigidBody>(null);
  const speedRef = useRef(0);
  const driveRef = useRef<Drive>("idle");
  const [view, setView] = useState<View>("entrance");
  const [flipZ, setFlipZ] = useState(false);
  const [ready, setReady] = useState(false);
  const [keys, setKeys] = useState(STOPPED_KEYS);
  const [trial, setTrial] = useState({ key: 0, position: [0, 0, 9.7] as Position, yaw: -Math.PI / 2 });
  const [sample, setSample] = useState({ position: [0, 0, 9.7] as Position, speed: 0 });
  const [collisions, setCollisions] = useState(0);
  const [status, setStatus] = useState("加载真实关卡和车辆…");
  const level = useMemo<GameLevel>(() => ({
    ...CARPORT_TEST_LEVEL,
    boundary: { ...CARPORT_TEST_LEVEL.boundary, size: 40 },
    // 场内独立摆放入口；外围保持闭合，通行测试不会驶出场地。
    facilities: [
      { kind: "entrance", position: [0, 0, 12], width: 1.8, flipZ },
      { kind: "fence", position: [19, 0, 0], rotationY: Math.PI / 2, width: 6 },
      { kind: "barrier", position: [-2, 0, 15.2], rotationY: -0.25, width: 1.5 },
    ],
    propObstacles: [
      ...(CARPORT_TEST_LEVEL.propObstacles ?? []),
      { kind: "xuegaotong", position: [-2.8, 0, 14.6] },
      { kind: "xuegaotong", position: [-1.05, 0, 15.5], rotation: [0, 0.5, 0] },
      { kind: "lixiangbaimo", position: [0, 0, 0], rotation: [0, Math.PI / 8, 0] },
    ],
  }), [flipZ]);

  const markReady = useCallback(() => {
    setReady(true);
    setStatus("场景已就绪，可拖动旋转或切换视角");
  }, []);

  const syncSpeed = useCallback((speed: number) => { speedRef.current = speed; }, []);
  const ignore = useCallback(() => {}, []);
  const handleCollision = useCallback(() => {
    // GameCar 的实际碰撞处理负责停车和坐标回退，这里仅停止试驾按键并计数。
    driveRef.current = "idle";
    setKeys(STOPPED_KEYS);
    setCollisions((count) => count + 1);
    setStatus("碰撞已触发，车辆停止；输入已释放");
  }, []);
  const handleSample = useCallback((position: Position, speed: number) => {
    setSample({ position, speed });
    if (driveRef.current === "entrance" && position[2] >= 16.5) {
      driveRef.current = "idle";
      setKeys(STOPPED_KEYS);
      setStatus("已通过入口，输入已释放；核对碰撞次数应为 0");
    }
    if (driveRef.current === "fence" && position[0] > 22) {
      driveRef.current = "idle";
      setKeys(STOPPED_KEYS);
      setStatus("异常：车辆越过围栏，输入已释放");
    }
  }, []);

  const startTrial = (kind: "entrance" | "fence") => {
    const position: Position = kind === "entrance" ? [0, 0, 7.5] : [16, 0, 0];
    driveRef.current = kind;
    speedRef.current = 0;
    setView(kind);
    setCollisions(0);
    setSample({ position, speed: 0 });
    setTrial((previous) => ({ key: previous.key + 1, position, yaw: kind === "entrance" ? -Math.PI / 2 : 0 }));
    setKeys({ ...STOPPED_KEYS, w: true });
    setStatus(kind === "entrance" ? "驶向入口：检查自动抬杆与无碰撞通行" : "驶向围栏：检查碰撞停车与回退");
  };

  const showView = (name: View) => {
    setView(name);
    if (name !== "entrance") return;
    const position: Position = [0, 0, 9.7];
    driveRef.current = "idle";
    speedRef.current = 0;
    setKeys(STOPPED_KEYS);
    setTrial((previous) => ({ key: previous.key + 1, position, yaw: -Math.PI / 2 }));
    setSample({ position, speed: 0 });
    setCollisions(0);
    setStatus("入口比例对照：真实车辆停在闸杆前，自动感应抬杆");
  };

  return (
    <main className="environment-preview">
      <header className="preview-toolbar">
        <strong>停车场环境验收</strong>
        {(Object.entries(VIEWPOINTS) as [View, typeof VIEWPOINTS[View]][]).map(([name, spec]) => (
          <button type="button" key={name} aria-pressed={view === name} onClick={() => showView(name)}>{spec.label}</button>
        ))}
        <button type="button" aria-pressed={flipZ} onClick={() => setFlipZ((value) => !value)}>上下翻转岗亭</button>
        <button type="button" disabled={!ready} onClick={() => startTrial("entrance")}>驶向入口</button>
        <button type="button" disabled={!ready} onClick={() => startTrial("fence")}>驶向围栏</button>
        <button type="button" onClick={() => {
          driveRef.current = "idle";
          setKeys(STOPPED_KEYS);
          setStatus("已释放输入，车辆自然减速");
        }}>停止输入</button>
      </header>
      <section className="preview-stage" aria-label="实际停车场三维场景">
        <Canvas shadows dpr={[1, 1.5]} camera={{ position: [30, 25, 34], fov: 45, near: 0.1, far: 400 }} gl={{ antialias: true }}>
          <color attach="background" args={[view === "streetlamp" ? "#151b23" : "#1d1919"]} />
          <Suspense fallback={null}>
            <Physics>
              <GameCar key={`preview-car-${trial.key}`} currentModel="xiaomi su7-action3"
                keyPressed={keys} health={100} onCollision={handleCollision}
                setWheelSpeed={syncSpeed} setChetoufangxiang={ignore}
                carRBRef={carRef} initialPos={trial.position} initialRotY={trial.yaw} />
              <ParkingLevel currentModel="xiaomi su7-action3" carRigidBodyRef={carRef}
                wheelSpeedRef={speedRef} levelIndex={0} levelConfigOverride={level}
                onExitGame={ignore} onParked={ignore} onInitTarget={ignore} />
              {/* 独立验收样品：底座贴 Y=0，双灯沿 X 展开；远离入口通行路径和路障样品。 */}
              <ParkingStreetlamp position={[3.3, 0, 15.2]} lit={view === "streetlamp"} />
              <Telemetry bodyRef={carRef} speedRef={speedRef} onSample={handleSample} onReady={markReady} />
            </Physics>
            <Lights />
          </Suspense>
          <ViewControls view={view} />
        </Canvas>
      </section>
      <footer className="preview-status">
        <output aria-live="polite" id="trial-status">{status}</output>
        <output id="collision-count">碰撞次数 {collisions}</output>
        <output id="car-position">坐标 {sample.position.map((value) => value.toFixed(2)).join(", ")}</output>
        <output id="car-speed">轮速 {sample.speed.toFixed(3)}</output>
      </footer>
    </main>
  );
}

// Vite 热替换时复用 React 根节点，避免重复 createRoot 产生警告或留下旧 Canvas。
const root = import.meta.hot?.data.root ?? createRoot(document.getElementById("root")!);
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(<ParkingEnvironmentPreview />);
