// 手动交互验证页：独立存档命名空间，不会修改玩家地图。
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Physics } from "@react-three/rapier";
import LevelEditor from "../src/components/LevelEditor";
import BezierRoad from "../src/components/parking/BezierRoad";
import { customMapToGameLevel, type CustomMap } from "../src/config/customLevels";

const actualStorage = window.localStorage;
Object.defineProperty(window, "localStorage", { value: {
  getItem: (key: string) => actualStorage.getItem(`road-editor-qa.${key}`),
  setItem: (key: string, value: string) => actualStorage.setItem(`road-editor-qa.${key}`, value),
} });

export function RoadEditorVerification() {
  const [map, setMap] = useState<CustomMap | null>(null);
  if (!map) return <LevelEditor onBack={() => {}} onPlay={setMap} />;
  const level = customMapToGameLevel(map);
  return (
    <div style={{ height: "100dvh", background: "#16222b" }}>
      <button style={{ position: "absolute", top: 20, left: 20, zIndex: 1, padding: 12 }} onClick={() => setMap(null)}>返回编辑器</button>
      <Canvas shadows camera={{ position: [12, 16, 16], fov: 45 }}>
        <ambientLight intensity={1.2} />
        <directionalLight position={[4, 12, -6]} intensity={3} castShadow shadow-mapSize={[2048, 2048]} />
        <Physics gravity={[0, -9.81, 0]}>
          {(level.roads ?? []).map((road, index) => <BezierRoad key={index} road={road} />)}
        </Physics>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[30, 24]} /><meshStandardMaterial color="#717b7d" roughness={.95} />
        </mesh>
        <gridHelper args={[24, 24, "#9ba9a9", "#889393"]} position={[0, .002, 0]} />
        <OrbitControls target={[0, 0, 0]} />
      </Canvas>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<RoadEditorVerification />);
