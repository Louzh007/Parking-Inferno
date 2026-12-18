import { useEffect, useMemo } from "react";
import { RigidBody, TrimeshCollider, useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { barrierMaterials } from "./concreteMaterials";
import { getConcreteBarrierDimensions } from "../../config/gameLevels";

interface ConcreteBarrierProps {
  position?: [number, number, number];
  rotationY?: number;
  /** 长度、底宽、混凝土本体高度；约 0.5 游戏单位对应 1 米。 */
  width?: number;
  depth?: number;
  height?: number;
  liftingLoops?: boolean;
}

type Vertex = [number, number, number];

/** 宽底座、斜面肩部和窄顶组成 Jersey 截面；端部小倒角避免生硬锐边。 */
function buildBarrierGeometry(width: number, depth: number, height: number) {
  const section = [
    [-0.5, 0], [0.5, 0], [0.5, 0.115], [0.46, 0.17],
    [0.225, 0.49], [0.18, 0.955], [0.145, 1],
    [-0.145, 1], [-0.18, 0.955], [-0.225, 0.49],
    [-0.46, 0.17], [-0.5, 0.115],
  ];
  const bevel = Math.min(0.009, depth * 0.04, height * 0.035, width * 0.02);
  const rings = [
    { x: -width / 2, inset: bevel },
    { x: -width / 2 + bevel, inset: 0 },
    { x: width / 2 - bevel, inset: 0 },
    { x: width / 2, inset: bevel },
  ].map(({ x, inset }) => section.map(([z, y]): Vertex =>
    [x, y * (height - 2 * inset) + inset, z * (depth - 2 * inset)],
  ));
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const triangle = (a: Vertex, b: Vertex, c: Vertex, end = false) => {
    const horizontal = !end && Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]) < 1e-8;
    for (const p of [a, b, c]) {
      positions.push(...p);
      uvs.push((end ? p[2] : p[0]) * 1.5 + 0.5,
        horizontal ? p[2] / depth + 0.5 : p[1] / height);
      // 底部积尘保持轻微暖灰色，不画夸张的黑色边条。
      const dirt = Math.exp(-p[1] / (height * 0.13)) * 0.12;
      colors.push(1 - dirt, 1 - dirt * 1.05, 1 - dirt * 1.18);
    }
  };
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < section.length; i++) {
      const next = (i + 1) % section.length;
      triangle(rings[r][i], rings[r + 1][i], rings[r + 1][next]);
      triangle(rings[r][i], rings[r + 1][next], rings[r][next]);
    }
  }
  const caps = THREE.ShapeUtils.triangulateShape(section.map(([z, y]) => new THREE.Vector2(z, y)), []);
  for (const [a, b, c] of caps) {
    triangle(rings[0][a], rings[0][b], rings[0][c], true);
    triangle(rings[3][c], rings[3][b], rings[3][a], true);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // 固定三角网格直接复用可见模型顶点，窄顶与斜肩不会被大长方体碰撞填平。
  const colliderVertices = new Float32Array(positions);
  const colliderIndices = Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
  return { geometry, colliderVertices, colliderIndices };
}

function buildLiftingLoops(width: number, depth: number, height: number) {
  const radius = Math.min(0.032, depth * 0.11, height * 0.12);
  const parts = [-1, 1].map((side) => new THREE.TorusGeometry(radius, radius * 0.18, 5, 12, Math.PI)
    .rotateY(Math.PI / 2).translate(side * width * 0.29, height - 0.002, 0));
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return geometry;
}

export default function ConcreteBarrier({
  position = [0, 0, 0], rotationY = 0, width, depth, height, liftingLoops = true,
}: ConcreteBarrierProps) {
  const { rapier } = useRapier();
  const dimensions = getConcreteBarrierDimensions({ width, depth, height });
  const model = useMemo(() => buildBarrierGeometry(dimensions.width, dimensions.depth, dimensions.height),
    [dimensions.width, dimensions.depth, dimensions.height]);
  const loops = useMemo(() => liftingLoops
    ? buildLiftingLoops(dimensions.width, dimensions.depth, dimensions.height) : null,
  [dimensions.width, dimensions.depth, dimensions.height, liftingLoops]);
  const materials = useMemo(barrierMaterials, []);
  useEffect(() => () => { model.geometry.dispose(); }, [model]);
  useEffect(() => () => { loops?.dispose(); }, [loops]);
  return <RigidBody type="fixed" colliders={false} position={position} rotation={[0, rotationY, 0]}
    userData={{ type: "parking-structure", part: "concrete-barrier" }}
    activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}>
    <group name="concrete-barrier">
      <mesh name="weathered-concrete" geometry={model.geometry} material={materials.concrete}
        castShadow receiveShadow dispose={null} />
      {loops && <mesh name="lifting-loops" geometry={loops} material={materials.steel}
        castShadow receiveShadow dispose={null} />}
    </group>
    <TrimeshCollider args={[model.colliderVertices, model.colliderIndices]} friction={0.9} restitution={0}
      activeCollisionTypes={rapier.ActiveCollisionTypes.ALL} />
  </RigidBody>;
}
