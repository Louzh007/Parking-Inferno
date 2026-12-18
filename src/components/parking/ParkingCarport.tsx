import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface ParkingCarportProps {
  /** 车棚中心；宽、深对应所覆盖车位的占地，不包含外侧立柱。 */
  position?: [number, number, number];
  rotationY?: number;
  width: number;
  depth: number;
  /** 屋面中央高度；车辆约高 0.75，默认 1.5 约对应现实 3 米。 */
  height?: number;
  /** auto 在俯视时淡化屋面，避免停车位和车辆被屋顶遮住。 */
  roofOpacity?: number | "auto";
  cutaway?: boolean;
  enabledCollisions?: boolean;
  onCollision?: () => void;
}

type CarportGeometry = {
  steel: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  concrete: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  posts: [number, number, number][];
};

/** 局部构件按材质合并：车棚的绘制数量不随钢梁和螺栓数量增加。 */
function makeCarportGeometry(width: number, depth: number, height: number): CarportGeometry {
  const steel: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  const concrete: THREE.BufferGeometry[] = [];
  const lamps: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const postX = width / 2 + 0.22;
  const postZ = depth / 2 + 0.14;
  const roofWidth = width + 0.88;
  const roofDepth = depth + 0.72;
  const slope = 0.055;
  const roofY = (z: number) => height - z * slope;

  function box(target: THREE.BufferGeometry[], size: [number, number, number], at: [number, number, number]) {
    target.push(new THREE.BoxGeometry(...size).translate(...at));
  }

  function beam(from: [number, number, number], to: [number, number, number], sectionDepth = 0.16, sectionWidth = 0.11) {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    const length = direction.length();
    direction.normalize();
    // 工字截面的深度沿世界竖直方向；竖柱则沿 Z 方向。
    const sectionZ = Math.abs(direction.y) > 0.98
      ? zAxis.clone()
      : up.clone().addScaledVector(direction, -direction.dot(up)).normalize();
    const sectionX = new THREE.Vector3().crossVectors(direction, sectionZ).normalize();
    const transform = new THREE.Matrix4().makeBasis(sectionX, direction, sectionZ);
    transform.setPosition(start.add(end).multiplyScalar(0.5));
    const flange = Math.min(0.014, sectionDepth * 0.11);
    const web = 0.009;
    for (const side of [-1, 1]) {
      steel.push(new THREE.BoxGeometry(sectionWidth, length, flange)
        .translate(0, 0, side * (sectionDepth - flange) / 2).applyMatrix4(transform));
    }
    steel.push(new THREE.BoxGeometry(web, length, sectionDepth - flange * 2).applyMatrix4(transform));
  }

  function brace(from: [number, number, number], to: [number, number, number]) {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    const geometry = new THREE.BoxGeometry(0.045, direction.length(), 0.045);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
    steel.push(geometry.translate(...start.add(end).multiplyScalar(0.5).toArray()));
  }

  const posts: [number, number, number][] = [];
  for (const x of [-postX, postX]) {
    for (const z of [-postZ, postZ]) {
      const top = roofY(z) - 0.12;
      posts.push([x, (top + 0.105) / 2, z]);
      box(concrete, [0.32, 0.08, 0.32], [x, 0.04, z]);
      box(trim, [0.22, 0.025, 0.24], [x, 0.0925, z]);
      beam([x, 0.105, z], [x, top, z], 0.16, 0.12);
      // 柱脚四颗螺母；保留低多边形，合并进同一金属网格。
      for (const dx of [-0.075, 0.075]) {
        for (const dz of [-0.085, 0.085]) {
          trim.push(new THREE.CylinderGeometry(0.012, 0.012, 0.018, 6)
            .translate(x + dx, 0.115, z + dz));
        }
      }
      // 肩部斜撑只落在四角外缘，不增加车辆进出方向的中间柱。
      brace([x, top - 0.44, z], [x - Math.sign(x) * 0.48, roofY(z) - 0.16, z]);
      brace([x, top - 0.4, z], [x, roofY(z - Math.sign(z) * 0.42) - 0.16, z - Math.sign(z) * 0.42]);
    }
    beam([x, roofY(-postZ) - 0.13, -postZ], [x, roofY(postZ) - 0.13, postZ], 0.16, 0.10);
  }
  for (const z of [-postZ, postZ]) {
    beam([-postX - 0.07, roofY(z) - 0.12, z], [postX + 0.07, roofY(z) - 0.12, z], 0.22, 0.14);
  }
  // 次梁沿整排车位均匀排列，屋面波纹使用真实的浅折线截面。
  const purlins = Math.max(2, Math.ceil(width / 1.8));
  for (let i = 0; i <= purlins; i++) {
    const x = -postX + postX * 2 * i / purlins;
    brace([x, roofY(-postZ) - 0.045, -postZ], [x, roofY(postZ) - 0.045, postZ]);
  }
  const divisions = Math.max(16, Math.ceil(roofWidth / 0.08) * 4);
  const roof = new THREE.PlaneGeometry(roofWidth, roofDepth, divisions, 1).rotateX(-Math.PI / 2);
  const points = roof.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const phase = ((x + roofWidth / 2) / 0.16) % 1;
    const rib = phase < 0.16 ? phase / 0.16 : phase < 0.32 ? 1 : phase < 0.48 ? (0.48 - phase) / 0.16 : 0;
    points.setY(i, roofY(points.getZ(i)) + Math.max(0, rib) * 0.018);
  }
  roof.computeVertexNormals();

  // 檐口与正面排水槽：薄板围出 U 形槽，保持可辨识的实体边缘。
  for (const side of [-1, 1]) {
    box(trim, [roofWidth, 0.09, 0.022], [0, roofY(side * roofDepth / 2) - 0.04, side * roofDepth / 2]);
    const fascia = new THREE.BoxGeometry(0.025, 0.09, roofDepth);
    fascia.rotateX(Math.atan(slope));
    trim.push(fascia.translate(side * roofWidth / 2, height - 0.04, 0));
  }
  const gutterZ = roofDepth / 2 + 0.045;
  const gutterY = roofY(roofDepth / 2) - 0.085;
  box(trim, [roofWidth, 0.018, 0.12], [0, gutterY, gutterZ]);
  box(trim, [roofWidth, 0.07, 0.018], [0, gutterY + 0.035, gutterZ + 0.055]);
  const downpipeX = -postX - 0.08;
  trim.push(new THREE.CylinderGeometry(0.026, 0.026, gutterY - 0.09, 8)
    .translate(downpipeX, (gutterY + 0.09) / 2, postZ + 0.06));
  box(lamps, [Math.max(0.3, width * 0.38), 0.018, 0.035], [-width * 0.24, height - 0.14, 0]);
  box(lamps, [Math.max(0.3, width * 0.38), 0.018, 0.035], [width * 0.24, height - 0.14, 0]);

  function merge(parts: THREE.BufferGeometry[]) {
    const result = mergeGeometries(parts, false);
    parts.forEach((geometry) => geometry.dispose());
    if (!result) throw new Error("Unable to merge parking carport geometry");
    return result;
  }
  return { steel: merge(steel), trim: merge(trim), concrete: merge(concrete), lamps: merge(lamps), roof, posts };
}

/** 小纹理只调节粗糙度；无外部资源，避免金属每个面都完全一致。 */
function makeRoughnessTexture() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 20117;
  for (let i = 0; i < size * size; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const value = 195 + (seed >>> 27);
    pixels.set([value, value, value, 255], i * 4);
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export default function ParkingCarport({
  position = [0, 0, 0],
  rotationY = 0,
  width,
  depth,
  height = 1.5,
  roofOpacity = "auto",
  cutaway = false,
  enabledCollisions = true,
  onCollision,
}: ParkingCarportProps) {
  const { rapier } = useRapier();
  const safeWidth = Math.max(0.8, width);
  const safeDepth = Math.max(1, depth);
  const safeHeight = Math.max(1.25, height);
  const geometry = useMemo(() => makeCarportGeometry(safeWidth, safeDepth, safeHeight), [safeWidth, safeDepth, safeHeight]);
  const roughness = useMemo(makeRoughnessTexture, []);
  const roofMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: "#9c9d91", metalness: 0.62, roughness: 0.64,
    roughnessMap: roughness, side: THREE.DoubleSide,
    transparent: true, opacity: 0.16, depthWrite: false, forceSinglePass: true,
  }), [roughness]);
  const modelRef = useRef<THREE.Group>(null);
  const roofRef = useRef<THREE.Mesh>(null);
  const cameraLocal = useRef(new THREE.Vector3());

  useEffect(() => () => {
    geometry.steel.dispose();
    geometry.trim.dispose();
    geometry.concrete.dispose();
    geometry.lamps.dispose();
    geometry.roof.dispose();
  }, [geometry]);
  useEffect(() => () => { roofMaterial.dispose(); }, [roofMaterial]);
  useEffect(() => () => { roughness.dispose(); }, [roughness]);

  useFrame(({ camera }, dt) => {
    if (!modelRef.current || !roofRef.current) return;
    camera.getWorldPosition(cameraLocal.current);
    modelRef.current.worldToLocal(cameraLocal.current);
    const target = cutaway ? 0 : typeof roofOpacity === "number"
      ? THREE.MathUtils.clamp(roofOpacity, 0, 1)
      : cameraLocal.current.y > safeHeight + 0.15 ? 0.16 : 1;
    roofMaterial.opacity = THREE.MathUtils.damp(roofMaterial.opacity, target, 9, Math.min(dt, 0.1));
    roofMaterial.depthWrite = roofMaterial.opacity > 0.98;
    roofRef.current.visible = roofMaterial.opacity > 0.005;
    roofRef.current.castShadow = roofMaterial.opacity > 0.75;
  });

  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={position}
      rotation={[0, rotationY, 0]}
      friction={0.8}
      userData={{ type: "parking-structure" }}
      activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}
      onCollisionEnter={onCollision}
    >
      <group ref={modelRef} name="parking-carport">
        <mesh geometry={geometry.steel} castShadow receiveShadow>
          <meshStandardMaterial color="#4d5a5c" metalness={0.78} roughness={0.57} roughnessMap={roughness} />
        </mesh>
        <mesh geometry={geometry.trim} castShadow receiveShadow>
          <meshStandardMaterial color="#89948f" metalness={0.82} roughness={0.49} roughnessMap={roughness} />
        </mesh>
        <mesh geometry={geometry.concrete} receiveShadow>
          <meshStandardMaterial color="#6d7068" roughness={0.92} />
        </mesh>
        <mesh geometry={geometry.lamps}>
          <meshStandardMaterial color="#e0ddc8" emissive="#e0d5a9" emissiveIntensity={0.8} />
        </mesh>
        <mesh ref={roofRef} name="parking-carport-roof" geometry={geometry.roof} material={roofMaterial} receiveShadow renderOrder={2} />
      </group>
      {enabledCollisions && geometry.posts.flatMap((post, index) => [
        // 立柱碰撞范围与钢柱上下端对齐；矮底座另配小盒体。
        <CuboidCollider
          key={`post-${index}`}
          args={[0.06, post[1] - 0.105, 0.08]}
          position={post}
          activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}
        />,
        <CuboidCollider
          key={`footing-${index}`}
          args={[0.16, 0.04, 0.16]}
          position={[post[0], 0.04, post[2]]}
          activeCollisionTypes={rapier.ActiveCollisionTypes.ALL}
        />,
      ])}
    </RigidBody>
  );
}
