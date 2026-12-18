import { useMemo } from "react";
import { Clone, useGLTF } from "@react-three/drei";
import { Mesh, MeshStandardMaterial, Object3D } from "three";

interface ParkingStreetlampProps {
  position?: [number, number, number];
  rotationY?: number;
  lit?: boolean;
}

const MODEL_URL = `${import.meta.env.BASE_URL}models/parking-streetlamp.glb`;
const LENS_MATERIAL_NAME = "Warm opal lens";
const UNLIT_LENS = new MeshStandardMaterial({ color: "#d6b881", roughness: 0.31 });

// 灯源位于灯罩下方，两个光斑分别朝灯杆两侧铺开。
const LAMP_HEADS = [
  { x: -0.75, y: 2.81, groundX: -2.1 },
  { x: 0.93, y: 3.05, groundX: 2.3 },
];

/** 底座中心是摆放原点，灯杆高度 3.2 个游戏单位。 */
export default function ParkingStreetlamp({
  position,
  rotationY = 0,
  lit = true,
}: ParkingStreetlampProps) {
  const { scene } = useGLTF(MODEL_URL);
  const targets = useMemo(() => LAMP_HEADS.map(({ groundX }) => {
    const target = new Object3D();
    target.position.set(groundX, 0, 0);
    return target;
  }), []);

  return (
    <group position={position} rotation-y={rotationY} dispose={null}>
      <Clone object={scene} castShadow receiveShadow inject={(object) => {
        if (!lit && object instanceof Mesh && object.material.name === LENS_MATERIAL_NAME) {
          return <primitive object={UNLIT_LENS} attach="material" />;
        }
        return null;
      }} />
      {lit && LAMP_HEADS.map(({ x, y }, index) => (
        <group key={x}>
          <primitive object={targets[index]} />
          <spotLight position={[x, y, 0]} target={targets[index]}
            color="#ffe0b2" intensity={32} angle={Math.PI / 3}
            penumbra={0.75} distance={8} decay={2} />
        </group>
      ))}
    </group>
  );
}
