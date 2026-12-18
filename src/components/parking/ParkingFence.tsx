import { useEffect, useMemo } from "react";
import { CuboidCollider, RigidBody, useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LevelBoundaryConfig } from "../../config/gameLevels";
import { buildFenceLayout, buildFenceSectionLayout, type FenceLayout } from "./boundaryLayout";

const TILE_SIZE = 0.135;

/** 一次生成镀锌菱形网的颜色/裁切、圆丝法线及粗糙度；无需下载图片。 */
function createWireTextures() {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const fract = (v: number) => v - Math.floor(v);
  const wireRadius = 0.032;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const da = Math.abs(fract(u + v) - 0.5);
      const db = Math.abs(fract(u - v) - 0.5);
      const distance = Math.min(da, db);
      const coverage = THREE.MathUtils.clamp((wireRadius - distance) * size + 0.5, 0, 1);
      const grain = Math.sin(x * 1.71 + y * 2.37) * Math.cos(y * 0.91 - x * 0.38);
      const dull = Math.max(0, Math.sin(u * 21 + v * 13) * Math.cos(v * 17 - u * 9) - 0.65);
      const i = (y * size + x) * 4;
      color.set([177 + grain * 12 - dull * 65, 187 + grain * 12 - dull * 85,
        182 + grain * 12 - dull * 95, coverage * 255], i);
      const round = Math.sqrt(Math.max(0, 1 - (distance / wireRadius) ** 2));
      height[y * size + x] = round * coverage;
      orm.set([255, 145 + grain * 15 + dull * 130, 205 - dull * 190, 255], i);
    }
  }
  const sample = (x: number, y: number) => height[((y + size) % size) * size + (x + size) % size];
  const n = new THREE.Vector3();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      n.set((sample(x - 1, y) - sample(x + 1, y)) * 1.8,
        (sample(x, y - 1) - sample(x, y + 1)) * 1.8, 1).normalize();
      normal.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255,
        (n.z * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
    }
  }
  const texture = (data: Uint8Array, srgb = false) => {
    const map = new THREE.DataTexture(data, size, size);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 4;
    if (srgb) map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    return map;
  };
  return { color: texture(color, true), normal: texture(normal), orm: texture(orm) };
}

function buildFenceGeometry(layout: FenceLayout) {
  const steel: THREE.BufferGeometry[] = [];
  const concrete: THREE.BufferGeometry[] = [];
  const net: THREE.BufferGeometry[] = [];
  const posts = new Map<string, [number, number]>();
  const up = new THREE.Vector3(0, 1, 0);
  const { height, baseY } = layout;
  function box(bucket: THREE.BufferGeometry[], w: number, h: number, d: number,
    x: number, y: number, z: number) {
    bucket.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  }
  function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number, sides = 8) {
    const direction = to.clone().sub(from);
    const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), sides);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
    geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    steel.push(geometry);
  }

  for (const run of layout.runs) {
    const dx = run.end[0] - run.start[0];
    const dz = run.end[1] - run.start[1];
    const length = Math.hypot(dx, dz);
    const count = Math.max(1, Math.ceil(length / layout.panelWidth));
    const width = length / count;
    const yaw = Math.atan2(-dz, dx);
    for (let p = 0; p <= count; p++) {
      const x = run.start[0] + dx * p / count;
      const z = run.start[1] + dz * p / count;
      posts.set(`${x.toFixed(4)},${z.toFixed(4)}`, [x, z]);
    }
    for (const y of [baseY + 0.15, baseY + height - 0.08]) {
      rod(new THREE.Vector3(run.start[0], y, run.start[1]),
        new THREE.Vector3(run.end[0], y, run.end[1]), 0.018);
    }
    // 网面使用很少的顶点；菱形铁丝及圆润截面由程序化贴图表现。
    for (let p = 0; p < count; p++) {
      const meshHeight = height - 0.25;
      const geometry = new THREE.PlaneGeometry(width - 0.04, meshHeight, 4, 3);
      const positions = geometry.attributes.position;
      const uv = geometry.attributes.uv;
      for (let j = 0; j < positions.count; j++) {
        const x = positions.getX(j);
        const y = positions.getY(j);
        positions.setZ(j, Math.sin(x * 4.7 + p * 2) * Math.cos(y * 3.2) * 0.004);
        uv.setXY(j, (x + width / 2) / TILE_SIZE, (y + meshHeight / 2) / TILE_SIZE);
      }
      geometry.computeVertexNormals();
      geometry.rotateY(yaw);
      geometry.translate(run.start[0] + dx * (p + 0.5) / count,
        baseY + height / 2 + 0.025, run.start[1] + dz * (p + 0.5) / count);
      net.push(geometry);
    }
  }
  for (const [x, z] of posts.values()) {
    box(concrete, 0.22, 0.075, 0.22, x, baseY + 0.0375, z);
    box(steel, 0.16, 0.012, 0.16, x, baseY + 0.081, z);
    rod(new THREE.Vector3(x, baseY + 0.085, z), new THREE.Vector3(x, baseY + height, z), 0.027);
    rod(new THREE.Vector3(x, baseY + height - 0.01, z),
      new THREE.Vector3(x, baseY + height + 0.018, z), 0.031);
    for (const y of [0.16, height - 0.09]) {
      rod(new THREE.Vector3(x, baseY + y - 0.012, z),
        new THREE.Vector3(x, baseY + y + 0.012, z), 0.032);
    }
    for (const ox of [-0.054, 0.054]) for (const oz of [-0.054, 0.054]) {
      box(steel, 0.016, 0.013, 0.016, x + ox, baseY + 0.094, z + oz);
    }
  }
  function merge(bucket: THREE.BufferGeometry[]) {
    const result = mergeGeometries(bucket, false)!;
    bucket.forEach((g) => g.dispose());
    return result;
  }
  return { steel: merge(steel), concrete: merge(concrete), net: merge(net) };
}

function WireFence({ layout }: { layout: FenceLayout }) {
  const geometry = useMemo(() => buildFenceGeometry(layout), [layout]);
  const textures = useMemo(createWireTextures, []);
  useEffect(() => () => {
    Object.values(geometry).forEach((g) => g.dispose());
  }, [geometry]);
  useEffect(() => () => {
    Object.values(textures).forEach((map) => map.dispose());
  }, [textures]);

  return (
    <group>
      <mesh geometry={geometry.steel} castShadow receiveShadow>
        <meshStandardMaterial color="#788782" metalness={0.56} roughness={0.55} />
      </mesh>
      <mesh geometry={geometry.concrete} castShadow receiveShadow>
        <meshStandardMaterial color="#777971" roughness={0.97} />
      </mesh>
      <mesh geometry={geometry.net} receiveShadow>
        <meshStandardMaterial map={textures.color} normalMap={textures.normal}
          roughnessMap={textures.orm} metalnessMap={textures.orm}
          roughness={0.85} metalness={1} side={THREE.DoubleSide}
          transparent alphaTest={0.01} depthWrite={false} forceSinglePass />
      </mesh>
    </group>
  );
}

type RailStyle = boolean | "steel" | "coast";

function RoadRails({ layout, style }: { layout: FenceLayout; style: RailStyle }) {
  const steel = style === "steel";
  const geometry = useMemo(() => {
    const pieces: THREE.BufferGeometry[] = [];
    for (const { start, end } of layout.runs) {
      const dx = end[0]-start[0], dz = end[1]-start[1];
      const length = Math.hypot(dx, dz);
      const count = Math.ceil(length / 1.5);
      function bar(t: number, y: number, w: number, h: number, d: number, color: string) {
        const g = new THREE.BoxGeometry(w,h,d).rotateY(Math.atan2(-dz,dx))
          .translate(start[0]+t*dx, y, start[1]+t*dz);
        const colors = new Float32Array(g.attributes.position.count * 3);
        const tint = new THREE.Color(color);
        for (let i=0;i<colors.length;i+=3) tint.toArray(colors,i);
        g.setAttribute("color", new THREE.BufferAttribute(colors,3));
        pieces.push(g);
      }
      if (style === "coast") {
        // 海岸步道式烤漆护栏。立柱缩进半个底座，使两个端头不突出碰撞范围。
        const h = layout.height, inset = .06, span = length - 2*inset;
        const ivory = "#fff3d9", vermilion = "#b8442e", iron = "#394746";
        for (const y of [.16, h-.09]) bar(.5,y,span,.054,.064,ivory);
        for (let i=0; i<=count; i++) {
          const t = (inset + span*i/count)/length;
          bar(t,.046,.12,.092,.12,iron);
          bar(t,h/2,.076,h-.04,.076,vermilion);
          bar(t,h-.015,.096,.03,.096,iron);
          bar(t,h-.071,.049,.049,.086,i===0 || i===count ? "#ffb634" : ivory);
          if (i===count) break;
          for (let k=1; k<6; k++) {
            bar(t+span*k/(6*count*length), (h+.07)/2,.022,h-.25,.022,ivory);
          }
        }
        continue;
      }
      if (steel) {
        bar(.5,.06,length,.12,.16,"#948f89");
        bar(.5,.38,length,.14,.085,"#85888c");
        for (const y of [.31,.38,.45]) bar(.5,y,length,.026,.13,"#c7cac6");
        for (let i=0;i<=count;i++) {
          if (dz && (!i || i===count)) continue;
          bar(i/count,.29,.085,.38,.15,"#707373");
          bar(i/count,.48,.092,.036,.155, i%4 ? "#b2b3ac" : "#eaa648");
        }
        continue;
      }
      for (let i=0;i<count;i++) {
        for (const y of [.2,.415]) bar((i+.5)/count, y, length/count-.008,.088,.07, i%3 ? "#79533b" : "#906749");
        if (dz && !i) continue;
        bar(i/count,.28,.12,.56,.14,"#593a2c");
        bar(i/count,.535,.126,.042,.145,i%3 ? "#bd9672" : "#e49c32");
      }
      if (!dz) bar(1,.28,.12,.56,.14,"#593a2c");
    }
    const merged = mergeGeometries(pieces)!;
    pieces.forEach(p => p.dispose());
    return merged;
  }, [layout, steel, style]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow castShadow><meshStandardMaterial vertexColors roughness={steel ? .48 : .88} metalness={steel ? .42 : 0} /></mesh>;
}

function FenceAssembly({ layout, rails }: { layout: FenceLayout; rails?: RailStyle }) {
  const { rapier } = useRapier();
  return (
    <group>
      {rails ? <RoadRails layout={layout} style={rails} /> : <WireFence layout={layout} />}
      <RigidBody type="fixed" colliders={false} activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}
        userData={{ type: "parking-structure", part: "fence" }}>
        {layout.runs.map((run, index) => {
          const dx = run.end[0] - run.start[0];
          const dz = run.end[1] - run.start[1];
          return <CuboidCollider key={index}
            args={[Math.hypot(dx, dz) / 2, layout.height / 2, layout.thickness / 2]}
            position={[(run.start[0] + run.end[0]) / 2, layout.baseY + layout.height / 2,
              (run.start[1] + run.end[1]) / 2]}
            rotation={[0, Math.atan2(-dz, dx), 0]}
            friction={0.8} restitution={0}
            activeCollisionTypes={rapier.ActiveCollisionTypes.ALL} />;
        })}
      </RigidBody>
    </group>
  );
}

/** 无尖刺外围栅栏：完整包围关卡，只用于限制玩家活动区域。 */
export default function ParkingFence({ boundary, rails }: { boundary: LevelBoundaryConfig; rails?: boolean | "steel" }) {
  const layout = useMemo(() => buildFenceLayout(boundary), [boundary]);
  return <group name="parking-boundary-fence"><FenceAssembly layout={layout} rails={rails} /></group>;
}

/** 自定义组件：可自由调整长度、高度、位置和朝向的单段栅栏。 */
export function ParkingFenceSection({
  position, rotationY = 0, length, height = 1.65, rails,
}: {
  position: [number, number, number];
  rotationY?: number;
  length: number;
  height?: number;
  rails?: RailStyle;
}) {
  const layout = useMemo(() => buildFenceSectionLayout(length, height), [length, height]);
  return <group name="parking-fence-section" position={position} rotation={[0, rotationY, 0]}>
    <FenceAssembly layout={layout} rails={rails} />
  </group>;
}
