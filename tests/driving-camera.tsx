/// <reference types="vite/client" />
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useThree } from "@react-three/fiber";
import { Physics, type RapierRigidBody } from "@react-three/rapier";
import { Group, PerspectiveCamera, Quaternion, Vector3 } from "three";
import GameCar from "../src/components/GameCar";
import { GameCamera, type DrivingCameraMode } from "../src/components/GameCamera";
import { Lights } from "../src/components/Lights";
import { VEHICLES } from "../src/config/vehicles";

const STOPPED = { w: false, a: false, s: false, d: false, space: false };
type DriveKey = "w" | "a" | "s" | "d";
type Position = [number, number, number];
const ORIGIN: Position = [0, 0, 0];
const EXPECTED_EYES: Record<string, Position> = {
  "xiaomi su7-action3": [0.105, 0.57, -0.2144],
  su7U2: [0.105, 0.59, -0.2263],
  "xiaomi-yu7": [0.02, 0.60, -0.1871],
};
interface Sample {
  state: "pass" | "fail" | "orbit";
  checks: string;
  position: string;
  eye: string;
  direction: string;
  movement: string;
}

function CameraTelemetry({ bodyRef, visualRef, speedRef, model, mode, neutralAfter, onSample }: {
  bodyRef: React.RefObject<RapierRigidBody | null>;
  visualRef: React.RefObject<Group | null>;
  speedRef: React.RefObject<number>;
  model: string;
  mode: DrivingCameraMode;
  neutralAfter: React.RefObject<number>;
  onSample: (sample: Sample) => void;
}) {
  const camera = useThree((state) => state.camera);
  const localEye = useRef(new Vector3());
  const localForward = useRef(new Vector3());
  const inverse = useRef(new Quaternion());
  const visualPosition = useRef(new Vector3());
  const expectedEye = useRef(new Vector3());
  const expectedForward = useRef(new Vector3(Math.cos(Math.PI / 30), -Math.sin(Math.PI / 30), 0));

  // Sample between frames: a remounted camera can subscribe after this component,
  // so sampling in useFrame would otherwise observe orbit controls' temporary pose.
  useEffect(() => {
    const sample = () => {
      const now = performance.now();
      const body = bodyRef.current;
      if (!body || !(camera instanceof PerspectiveCamera)) return;
      const position = body.translation();
      const rotation = body.rotation();
      if (visualRef.current) {
        visualRef.current.getWorldPosition(visualPosition.current);
        visualRef.current.getWorldQuaternion(inverse.current).invert();
      } else {
        visualPosition.current.set(position.x, position.y, position.z);
        inverse.current.set(rotation.x, rotation.y, rotation.z, rotation.w).invert();
      }
      localEye.current.copy(camera.position).sub(visualPosition.current).applyQuaternion(inverse.current);
      camera.getWorldDirection(localForward.current).applyQuaternion(inverse.current);
      expectedEye.current.set(...EXPECTED_EYES[model]);
      const eyeError = localEye.current.distanceTo(expectedEye.current);
      const forwardError = localForward.current.angleTo(expectedForward.current) * 180 / Math.PI;
      const neutral = now >= neutralAfter.current;
      const fovPass = Math.abs(camera.fov - (mode === "cockpit" ? 70 : 40)) < 0.01;
      const nearPass = Math.abs(camera.near - (mode === "cockpit" ? 0.015 : 0.1)) < 0.0001;
      const pass = fovPass && nearPass && (mode !== "cockpit" || (eyeError < 0.005 && (!neutral || forwardError < 0.6)));
      const tuple = (vector: Vector3) => vector.toArray().map((n) => n.toFixed(3)).join(", ");
      const yaw = Math.atan2(2 * (rotation.w * rotation.y + rotation.x * rotation.z), 1 - 2 * (rotation.y ** 2 + rotation.z ** 2)) * 180 / Math.PI;
      onSample({
        state: pass ? (mode === "cockpit" ? "pass" : "orbit") : "fail",
        checks: `${pass ? "PASS" : "FAIL"} · FOV ${camera.fov.toFixed(0)} ${fovPass ? "✓" : "✗"} · near ${camera.near.toFixed(3)} ${nearPass ? "✓" : "✗"}${mode === "cockpit" ? ` · 眼位误差 ${eyeError.toFixed(4)} · ${neutral ? `朝前误差 ${forwardError.toFixed(2)}°` : "转头 / 回正中"}` : " · 外部观察"}`,
        position: `车身 ${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)} · 朝向 ${yaw.toFixed(1)}°`,
        eye: `相机局部位置 ${tuple(localEye.current)}`,
        direction: `相机局部前向 ${tuple(localForward.current)}`,
        movement: `${Math.abs(speedRef.current) < 0.01 ? "静止" : speedRef.current < 0 ? "倒车 R" : "前进 D"} · 轮速 ${speedRef.current.toFixed(3)}`,
      });
    };
    const timer = window.setInterval(sample, 100);
    return () => window.clearInterval(timer);
  }, [camera, bodyRef, visualRef, speedRef, model, mode, neutralAfter, onSample]);
  return null;
}

/** Stable manual regression scene: production car/camera, no countdown or result modal. */
export function DrivingCameraPreview() {
  const [model, setModel] = useState(VEHICLES[0].id);
  const [mode, setMode] = useState<DrivingCameraMode>("cockpit");
  const [keys, setKeys] = useState(STOPPED);
  const [trial, setTrial] = useState({ key: 0, yaw: 0 });
  const [sample, setSample] = useState<Sample | null>(null);
  const bodyRef = useRef<RapierRigidBody>(null);
  const visualRef = useRef<Group>(null);
  const speedRef = useRef(0);
  const neutralAfter = useRef(0);
  const changeKey = useCallback((key: DriveKey, pressed: boolean) => {
    setKeys((previous) => previous[key] === pressed ? previous : { ...previous, [key]: pressed });
  }, []);
  const reset = (degrees = trial.yaw * 180 / Math.PI) => {
    setKeys(STOPPED);
    speedRef.current = 0;
    neutralAfter.current = performance.now() + 200;
    setTrial((previous) => ({ key: previous.key + 1, yaw: degrees * Math.PI / 180 }));
  };

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.matches("input, select, textarea, button")) return;
      const key = event.key.toLowerCase();
      if (key in STOPPED && key !== "space") { event.preventDefault(); changeKey(key as DriveKey, true); }
      if (key === "v" && !event.repeat) setMode((current) => current === "cockpit" ? "orbit" : "cockpit");
    };
    const keyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key in STOPPED && key !== "space") changeKey(key as DriveKey, false);
    };
    const clear = () => { setKeys(STOPPED); neutralAfter.current = performance.now() + 1800; };
    const lookDown = (event: PointerEvent) => {
      if (event.button === 0 && event.target instanceof HTMLCanvasElement) neutralAfter.current = Infinity;
    };
    const lookUp = (event: PointerEvent) => {
      if (event.button === 0) neutralAfter.current = performance.now() + 1800;
    };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", clear);
    window.addEventListener("pointerdown", lookDown, true);
    window.addEventListener("pointerup", lookUp, true);
    window.addEventListener("pointercancel", clear);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", clear);
      window.removeEventListener("pointerdown", lookDown, true);
      window.removeEventListener("pointerup", lookUp, true);
      window.removeEventListener("pointercancel", clear);
    };
  }, [changeKey]);

  return <main className="camera-preview">
    <header className="camera-toolbar">
      <strong>车内驾驶视角验收</strong>
      <button type="button" aria-pressed={mode === "cockpit"} onClick={(event) => {
        setMode((current) => current === "cockpit" ? "orbit" : "cockpit");
        neutralAfter.current = performance.now() + 200;
        event.currentTarget.blur();
      }}>{mode === "cockpit" ? "切换到车外视角" : "切换到车内视角"}（V）</button>
      <select aria-label="测试车型" value={model} onChange={(event) => { setModel(event.target.value); reset(); event.currentTarget.blur(); }}>
        {VEHICLES.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.label}</option>)}
      </select>
      {[0, 90, 180, -90].map((degrees) => <button type="button" key={degrees} aria-pressed={Math.abs(trial.yaw * 180 / Math.PI - degrees) < 0.01}
        onClick={(event) => { reset(degrees); event.currentTarget.blur(); }}>朝向 {degrees}°</button>)}
      <button type="button" onClick={(event) => { reset(); event.currentTarget.blur(); }}>重置位置</button>
    </header>
    <section className="camera-stage" aria-label="驾驶视角测试场景">
      <Canvas shadows dpr={[1, 1.5]} camera={{ position: [0, 3, 6], fov: 40, near: 0.1, far: 400 }}>
        <color attach="background" args={["#b9cfcc"]} />
        <fog attach="fog" args={["#b9cfcc", 65, 180]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
          <planeGeometry args={[400, 400]} /><meshStandardMaterial color="#59645b" roughness={1} />
        </mesh>
        <gridHelper args={[200, 100, "#e2e4c8", "#87958b"]} position={[0, 0.001, 0]} />
        {[[12, 0, "#e78f67"], [-12, 0, "#73a4dd"], [0, 12, "#d6bc63"], [0, -12, "#96bd80"]].map(([x, z, color]) =>
          <mesh key={`${x}-${z}`} position={[Number(x), 1.5, Number(z)]} castShadow>
            <boxGeometry args={[1.5, 3, 1.5]} /><meshStandardMaterial color={String(color)} />
          </mesh>)}
        <Suspense fallback={null}>
          <Physics>
            <GameCar key={`${model}-${trial.key}`} currentModel={model} cameraMode={mode} keyPressed={keys}
              health={100} onCollision={() => {}} setWheelSpeed={(speed: number) => { speedRef.current = speed; }}
              setChetoufangxiang={() => {}}
              carRBRef={bodyRef} carVisualRef={visualRef} initialPos={ORIGIN} initialRotY={trial.yaw} />
          </Physics>
          <GameCamera key={`camera-${model}-${trial.key}`} carRBRef={bodyRef} carVisualRef={visualRef} initialPos={ORIGIN} initialRotY={trial.yaw} currentModel={model} cameraMode={mode} />
          <CameraTelemetry bodyRef={bodyRef} visualRef={visualRef} speedRef={speedRef} model={model} mode={mode} neutralAfter={neutralAfter} onSample={setSample} />
          <Lights />
        </Suspense>
      </Canvas>
      <div className="camera-drive" aria-label="驾驶操作">
        {([['a', 'A 左转'], ['w', 'W 前进'], ['s', 'S 刹车 / 倒车'], ['d', 'D 右转']] as const).map(([key, label]) =>
          <button type="button" key={key} aria-pressed={keys[key]}
            onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); changeKey(key, true); }}
            onPointerUp={(event) => { changeKey(key, false); event.currentTarget.releasePointerCapture(event.pointerId); }}
            onPointerCancel={() => changeKey(key, false)} onLostPointerCapture={() => changeKey(key, false)}>{label}</button>)}
      </div>
    </section>
    <footer className="camera-status">
      <output id="camera-checks" data-state={sample?.state} aria-live="polite">{sample?.checks ?? "加载真实车辆…"}</output>
      <output id="car-motion">{sample?.movement}</output>
      <output id="car-pose">{sample?.position}</output>
      <output id="camera-local-position">{sample?.eye}</output>
      <output id="camera-local-forward">{sample?.direction}</output>
    </footer>
    <p className="camera-help">WASD 驾驶 · V 切换视角 · 车内按住鼠标左键转头，松开回正。依次测试三种车型、四个初始朝向、前进转弯及倒车；回正后应显示 PASS。橙柱 +X，蓝柱 −X，黄柱 +Z，绿柱 −Z。没有倒计时。</p>
  </main>;
}

const root = import.meta.hot?.data.root ?? createRoot(document.getElementById("root")!);
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(<DrivingCameraPreview />);
