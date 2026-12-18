import { useEffect, useMemo } from "react";
import { CuboidCollider, RigidBody, useRapier } from "@react-three/rapier";
import * as THREE from "three";
import {
  applyParkingAsphaltUVs,
  getParkingAsphaltMaterial,
  getParkingPaintMaterial,
} from "./parkingAsphalt";
import {
  ROAD_SURFACE_Y,
  ROAD_CENTERLINE_WIDTH,
  buildRoadCenterlineDashes,
  buildRoadCurbColliders,
  sampleRoad,
  type BezierRoadConfig,
  type RoadSample,
} from "../../config/roads";

type Vertex = [number, number, number];

/** 路面和路沿直接共享采样截面，整条弯道只使用连续网格。 */
function buildRoadMeshes(samples: RoadSample[], curbWidth: number, curbHeight: number, dashes: RoadSample[][], road: BezierRoadConfig) {
  const asphalt: number[] = [];
  const concrete: number[] = [];
  const paint: number[] = [];
  const centerline: number[] = [];
  const quad = (bucket: number[], a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
    bucket.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const vertex = (p: RoadSample, offset: number, y: number): Vertex =>
    [p.center.x - p.tangent.z * offset, y, p.center.z + p.tangent.x * offset];
  const halfWidth = samples.length ? Math.hypot(samples[0].left.x - samples[0].center.x,
    samples[0].left.z - samples[0].center.z) : 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    quad(asphalt, vertex(a, halfWidth, ROAD_SURFACE_Y), vertex(b, halfWidth, ROAD_SURFACE_Y),
      vertex(b, -halfWidth, ROAD_SURFACE_Y), vertex(a, -halfWidth, ROAD_SURFACE_Y));
    for (const side of [1, -1]) {
      const inner = halfWidth * side;
      const outer = (halfWidth + curbWidth) * side;
      const bevel = Math.min(0.035, curbWidth / 4);
      const topInner = inner + bevel * side;
      const topOuter = outer - bevel * side;
      const shoulderY = curbHeight - bevel;
      // 小倒角让抬高的混凝土边缘在光照下清楚可见。
      for (const [u, v, y1, y2] of [
        [inner, inner, 0, shoulderY],
        [inner, topInner, shoulderY, curbHeight],
        [topInner, topOuter, curbHeight, curbHeight],
        [topOuter, outer, curbHeight, shoulderY],
        [outer, outer, shoulderY, 0],
      ]) {
        quad(concrete, vertex(a, u, y1), vertex(b, u, y1), vertex(b, v, y2), vertex(a, v, y2));
      }
      const lineOffset = (halfWidth - 0.15) * side;
      quad(paint, vertex(a, lineOffset + 0.025, ROAD_SURFACE_Y + 0.002),
        vertex(b, lineOffset + 0.025, ROAD_SURFACE_Y + 0.002),
        vertex(b, lineOffset - 0.025, ROAD_SURFACE_Y + 0.002),
        vertex(a, lineOffset - 0.025, ROAD_SURFACE_Y + 0.002));
    }
  }
  for (const end of [samples[0], samples.at(-1)]) {
    if (!end) continue;
    for (const side of [1, -1]) {
      const inner = halfWidth * side;
      const outer = (halfWidth + curbWidth) * side;
      quad(concrete, vertex(end, inner, 0), vertex(end, outer, 0),
        vertex(end, outer, curbHeight), vertex(end, inner, curbHeight));
    }
  }
  for (const dash of dashes) {
    for (let i = 1; i < dash.length; i++) {
      const a = dash[i - 1];
      const b = dash[i];
      const halfLine = ROAD_CENTERLINE_WIDTH / 2;
      quad(centerline, vertex(a, halfLine, ROAD_SURFACE_Y + 0.003),
        vertex(b, halfLine, ROAD_SURFACE_Y + 0.003),
        vertex(b, -halfLine, ROAD_SURFACE_Y + 0.003),
        vertex(a, -halfLine, ROAD_SURFACE_Y + 0.003));
    }
  }
  const geometry = (vertices: number[]) => {
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    const uvs = vertices.flatMap((value, i) => i % 3 === 0 ? [value * 2, vertices[i + 2] * 2] : []);
    result.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    result.computeVertexNormals();
    return result;
  };
  return {
    asphalt: applyParkingAsphaltUVs(geometry(asphalt), road.position, road.rotationY),
    concrete: geometry(concrete), paint: geometry(paint), centerline: geometry(centerline),
  };
}

export default function BezierRoad({ road }: { road: BezierRoadConfig }) {
  const { rapier } = useRapier();
  const samples = useMemo(() => sampleRoad(road), [road]);
  const dashes = useMemo(() => buildRoadCenterlineDashes(road, samples), [road, samples]);
  const meshes = useMemo(() => buildRoadMeshes(samples, road.curbWidth, road.curbHeight, dashes, road),
    [samples, road, dashes]);
  const colliders = useMemo(() => buildRoadCurbColliders(road), [road]);
  const asphaltMaterial = useMemo(getParkingAsphaltMaterial, []);
  const edgePaintMaterial = useMemo(() => getParkingPaintMaterial("road-edge"), []);
  const centerPaintMaterial = useMemo(() => getParkingPaintMaterial("road-center"), []);
  useEffect(() => () => Object.values(meshes).forEach((geometry) => geometry.dispose()), [meshes]);

  return <group name="bezier-road" position={road.position} rotation={[0, road.rotationY ?? 0, 0]}>
    <mesh name="road-surface" geometry={meshes.asphalt} material={asphaltMaterial} receiveShadow dispose={null} />
    <mesh name="road-curbs" geometry={meshes.concrete} castShadow receiveShadow>
      <meshStandardMaterial color="#c5c2b7" roughness={0.93} side={THREE.DoubleSide} />
    </mesh>
    <mesh name="road-edge-lines" geometry={meshes.paint} material={edgePaintMaterial} receiveShadow dispose={null} />
    {dashes.length > 0 && <mesh name="road-center-line" geometry={meshes.centerline} material={centerPaintMaterial} receiveShadow dispose={null} />}
    {/* 固定路沿需主动启用 kinematic/fixed 接触，车辆会沿用围栏的停车/回退逻辑。 */}
    <RigidBody type="fixed" colliders={false} userData={{ type: "parking-structure", part: "road-curb" }}
      activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}>
      {colliders.map((collider, index) => <CuboidCollider key={index}
        args={collider.halfExtents} position={collider.position} rotation={[0, collider.rotationY, 0]}
        friction={0.85} restitution={0} activeCollisionTypes={rapier.ActiveCollisionTypes.ALL} />)}
    </RigidBody>
  </group>;
}
