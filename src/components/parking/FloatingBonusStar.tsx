import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { soundEvent } from "../../audio/events";
import type { DesertStar } from "../../config/desertStar";
import {
  createStarCrystal, crystalVertex, crystalFragment, auraVertex, auraFragment,
  ringVertex, ringFragment, sparkleVertex, sparkleFragment,
} from "./bonusStarEffects";

interface FloatingBonusStarProps {
  movingStar?: DesertStar | null;
  position: [number, number, number];
  carRigidBodyRef: RefObject<RapierRigidBody | null>;
  onCollect: () => void;
}

const crystal = createStarCrystal();
const PICKUP_RADIUS_SQ = 1.32 * 1.32;
// 刚体原点在车底。保留水平吸附，车底高于星顶时允许从上方跃过。
crystal.computeBoundingBox();
const STAR_TOP = crystal.boundingBox!.max.y;

export function FloatingBonusStar({ position, movingStar, carRigidBodyRef, onCollect }: FloatingBonusStarProps) {
  const [px, py, pz] = position;
  const root = useRef<THREE.Group>(null);
  const floating = useRef<THREE.Group>(null);
  const star = useRef<THREE.Mesh>(null);
  const collected = useRef(false);
  const uniforms = useMemo(() => ({
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    time: new THREE.Uniform(0),
    burst: new THREE.Uniform(0),
  }), []);
  const light = { uniforms, fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  useFrame((_, delta) => {
    if (!root.current?.visible || !star.current || !floating.current) return;
    const dt = Math.min(delta, .05);
    const t = uniforms.time.value += dt;
    if (movingStar) root.current.position.set(movingStar.x, 0, movingStar.z);
    const starY = py + .07 * Math.sin(t * 2.6) + (movingStar?.lift ?? 0);
    const rb = carRigidBodyRef.current;
    if (!collected.current && rb && (!movingStar || movingStar.leg === 2)) {
      const pos = rb.translation();
      const dx = pos.x - (movingStar?.x ?? px), dz = pos.z - (movingStar?.z ?? pz);
      if (pos.y <= starY + STAR_TOP && dx * dx + dz * dz <= PICKUP_RADIUS_SQ) {
        collected.current = true;
        soundEvent({ type: "scene", cue: "star" });
        onCollect();
      }
    }
    // 拾取后光环扩散，星体上浮收拢，粒子向外散开。
    if (collected.current) {
      uniforms.burst.value = Math.min(1, uniforms.burst.value + dt / .42);
      if (uniforms.burst.value === 1) {
        root.current.visible = false;
        return;
      }
    }
    const u = uniforms.burst.value;
    floating.current.position.y = starY + u * .52;
    star.current.rotation.set(.12 * Math.cos(t), .48 * Math.sin(t * 1.55), .07 * Math.sin(t * 1.2) + u * 1.25);
    star.current.scale.setScalar(1 + .27 * Math.sin(u * Math.PI) - u * u);
  }, -0.05); // 物理更新后、停车结算前完成拾取。

  return (
    <group ref={root} position={[px, 0, pz]}>
      <mesh position-y={.018} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.6, 1.6]} />
        <shaderMaterial {...light} vertexShader={ringVertex} fragmentShader={ringFragment} />
      </mesh>
      <group ref={floating} position-y={py}>
        <mesh renderOrder={1}>
          <planeGeometry args={[1.82, 1.82]} />
          <shaderMaterial {...light} vertexShader={auraVertex} fragmentShader={auraFragment} />
        </mesh>
        <mesh ref={star} geometry={crystal} renderOrder={2}>
          <shaderMaterial uniforms={uniforms} fog transparent depthWrite={false} side={THREE.DoubleSide}
            vertexShader={crystalVertex} fragmentShader={crystalFragment} />
        </mesh>
        <instancedMesh args={[undefined, undefined, 26]} renderOrder={3} frustumCulled={false}>
          <planeGeometry />
          <shaderMaterial {...light} vertexShader={sparkleVertex} fragmentShader={sparkleFragment} />
        </instancedMesh>
      </group>
    </group>
  );
}
