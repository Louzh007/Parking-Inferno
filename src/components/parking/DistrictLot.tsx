import { useEffect, useMemo } from "react";
import { RigidBody, ConvexHullCollider, useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { barrierMaterials } from "./concreteMaterials";
import { getParkingPaintMaterial } from "./parkingAsphalt";
import { getLighting, useDrivingEnvironment } from "../../config/drivingEnvironment";
import { median, medianHull } from "../../config/districtMedian";

const span = median.right - median.left;
const center = (median.right + median.left) / 2;

function combine(parts: THREE.BufferGeometry[]) {
  const result = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  return result;
}

function markings() {
  const yellow: THREE.BufferGeometry[] = [];
  const white: THREE.BufferGeometry[] = [];
  const stripe = (x: number, z: number, length: number, angle = 0, width = .066, paint = yellow) => {
    paint.push(new THREE.PlaneGeometry(length, width).rotateX(-Math.PI/2).rotateY(angle).translate(x,.002,z));
  };
  function hatch(x: number, z: number, w: number, d: number) {
    for (const sign of [-1,1]) {
      stripe(x,z+sign*d/2,w);
      stripe(x+sign*w/2,z,d,Math.PI/2);
    }
    for (let step = .44; step < w+d; step += .51) {
      const a = Math.max(0,step-d), b = Math.min(w,step);
      stripe(x-w/2+(a+b)/2, z-d/2+step-(a+b)/2, (b-a)*Math.SQRT2, Math.PI/4);
    }
  }
  hatch(-3.85, 2.23, 1.1, 3.32);
  hatch(-6.36, -2.5, 1.02, 2.8);
  hatch(-9.44,-.47,3.3,1.16);
  hatch(6.2,2.22,1.03,3.3);
  for (const z of [-5.87,5.82]) {
    for (let i = -3; i <= 3; i++) stripe(i*2,z,1.05,0,.062,i%3 ? white : yellow);
  }
  for (const s of [-1,1]) {
    const x = s*6.53, z = s*4.4;
    stripe(x,z,1.2,Math.PI/2,.105,white);
    for (const dir of [-1,1]) stripe(x+dir*.132,z+s*.43,.44,dir*s*.81,.105,white);
  }
  return { yellow: combine(yellow), white: combine(white) };
}

function paving() {
  const parts: THREE.BufferGeometry[] = [];
  const stones: THREE.BufferGeometry[] = [];
  const { left, right, radius, segments, height, pavingHeight } = median;
  const inner = radius - .11;
  const count = Math.round(span / .87);
  const step = span / count;
  // A continuous bed under the expansion joints, including the former central gap.
  parts.push(new THREE.BoxGeometry(span, pavingHeight-.008, radius*2-.01)
    .translate(center, (pavingHeight-.008)/2, 0));
  for (let i=0; i<count; i++) {
    const x = left + (i+.5)*step;
    parts.push(new THREE.BoxGeometry(step-.008, .008, inner*2).translate(x, pavingHeight-.004, 0));
    for (const sign of [-1, 1]) {
      stones.push(new THREE.BoxGeometry(step-.006, height, radius-inner)
        .translate(x, height/2, sign*(radius+inner)/2));
    }
  }
  for (const x of [left, right]) {
    const start = x === left ? Math.PI : 0;
    parts.push(new THREE.CylinderGeometry(inner, inner, pavingHeight, segments, 1, false, start, Math.PI)
      .translate(x, pavingHeight/2, 0));
    // Split the top normals from the side walls to match the straight kerbstones.
    const outerTop = new THREE.Vector2(radius, height), innerTop = new THREE.Vector2(inner, height);
    const edge = new THREE.LatheGeometry([
      new THREE.Vector2(radius, 0), outerTop, outerTop, innerTop, innerTop, new THREE.Vector2(inner, 0),
    ], segments, start, Math.PI);
    stones.push(edge.translate(x, 0, 0));
  }
  return { pads: combine(parts), curbs: combine(stones) };
}

function MedianLight({ x, brightness }: { x: number; brightness: number }) {
  const target = useMemo(() => {
    const aim = new THREE.Object3D();
    aim.position.set(x - .42, 0, .85);
    return aim;
  }, [x]);
  return <>
    <primitive object={target} />
    <spotLight target={target} position={[x-.4, 2.9, .14]} color="#ffd196"
      angle={1.09} penumbra={.62} distance={8} decay={2} intensity={brightness*63} />
  </>;
}

export default function DistrictLot() {
  const { rapier } = useRapier();
  const hull = useMemo(medianHull, []);
  const light = getLighting(useDrivingEnvironment());
  const geometry = useMemo(() => ({ ...markings(), ...paving() }), []);
  const materials = useMemo(() => {
    const white = getParkingPaintMaterial("spot");
    const yellow = white.clone();
    yellow.onBeforeCompile = white.onBeforeCompile;
    yellow.color.set("#e7b850");
    yellow.opacity = .85;
    const concrete = barrierMaterials().concrete.clone();
    concrete.vertexColors = false;
    return { white, yellow, concrete };
  }, []);
  useEffect(() => () => {
    Object.values(geometry).forEach(g => g.dispose());
    materials.yellow.dispose();
    materials.concrete.dispose();
  }, [geometry, materials]);

  return (
    <group name="district-median">
      <mesh rotation-x={-Math.PI/2} position={[center,.003,0]}>
        <planeGeometry args={[span+1.65,1.86]} />
        <shaderMaterial transparent depthWrite={false}
          uniforms={{ span: { value: span }, radius: { value: median.radius } }}
          vertexShader={`
            varying vec2 pos;
            void main() {
              pos = position.xy;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
            }
          `}
          fragmentShader={`
            varying vec2 pos;
            uniform float span, radius;
            void main() {
              float d = length(vec2(max(abs(pos.x)-span*.5,0.),pos.y));
              gl_FragColor = vec4(.007,.005,.004,.72*(1.-smoothstep(radius-.07,radius+.21,d)));
            }
          `} />
      </mesh>
      <mesh geometry={geometry.yellow} material={materials.yellow} receiveShadow />
      <mesh geometry={geometry.white} material={materials.white} receiveShadow />
      <mesh geometry={geometry.pads} material={materials.concrete} receiveShadow castShadow />
      <mesh geometry={geometry.curbs} receiveShadow castShadow>
        <meshStandardMaterial color="#aca390" roughness={.85} />
      </mesh>
      <RigidBody type="fixed" colliders={false} userData={{ type: "parking-structure", part: "road-curb" }}>
        <ConvexHullCollider args={[hull]} activeCollisionTypes={rapier.ActiveCollisionTypes.ALL} />
      </RigidBody>
      {/* 只由场景方向光投影，避免为两盏路灯重复绘制周围车辆。 */}
      {light.windows > 0 && <>
        {median.lamps.map(x => <MedianLight key={x} x={x} brightness={light.windows} />)}
        <pointLight position={[-10.9, 2.8, 1.3]} intensity={light.windows*49}
          distance={6.8} decay={2} color="#ffce88" />
        <pointLight position={[-1.1, 2.9, -10.48]} intensity={light.windows*83}
          distance={7.5} decay={2} color="#ffd092" />
      </>}
    </group>
  );
}
