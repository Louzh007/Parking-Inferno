import StreetFront from "./StreetFront";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../config/drivingEnvironment";
import { perimeterLamp } from "./perimeterLamp";
import { median } from "../../config/districtMedian";

import { districtAtlas, districtBlocks, facadeVertex, facadeFragment } from "./districtSkyline";

function Instances({ matrices, children, geometry, material }: {
  matrices: THREE.Matrix4[];
  children?: React.ReactNode;
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);
  return (
    <instancedMesh ref={ref} args={[geometry, material, matrices.length]}>
      {children}
    </instancedMesh>
  );
}

function LensMaterial({ brightness }: { brightness: number }) {
  return <meshStandardMaterial color="#e6d3b0" emissive="#ffd8a2" emissiveIntensity={brightness*18} />;
}

function MedianLamps({ brightness }: { brightness: number }) {
  const { scene } = useGLTF(`${import.meta.env.BASE_URL}models/parking-streetlamp.glb`);
  const parts = useMemo(() => {
    const posts = median.lamps.map(x => new THREE.Matrix4().makeTranslation(x, median.pavingHeight, 0));
    const parts: { mesh: THREE.Mesh<THREE.BufferGeometry,THREE.Material>; transforms: THREE.Matrix4[] }[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse(mesh => {
      if (mesh instanceof THREE.Mesh) parts.push({
        mesh, transforms: posts.map(m => m.clone().multiply(mesh.matrixWorld)),
      });
    });
    return parts;
  }, [scene]);
  return parts.map(({ mesh, transforms }) => mesh.material.name === "Warm opal lens"
    ? <Instances matrices={transforms} key={mesh.uuid} geometry={mesh.geometry}>
        <LensMaterial brightness={brightness} />
      </Instances>
    : <Instances matrices={transforms} key={mesh.uuid} geometry={mesh.geometry} material={mesh.material} />
  );
}

function PerimeterLamps({ radius, brightness, district }: { radius: number; brightness: number; district?: boolean }) {
  const uniforms = useMemo(() => ({ strength: { value: 0 } }), []);
  useLayoutEffect(() => { uniforms.strength.value = brightness; }, [uniforms, brightness]);
  const lamp = useMemo(perimeterLamp, []);
  useLayoutEffect(() => () => {
    lamp.frame.dispose();
    lamp.lenses.dispose();
  }, [lamp]);
  const { posts, pools } = useMemo(() => {
    const posts: THREE.Matrix4[] = [];
    const pools: THREE.Matrix4[] = [];
    for (let side = 0; side < 4; side++) {
      for (const ratio of [-.66, 0, .66]) {
        const post = new THREE.Matrix4().makeRotationY(side * Math.PI/2)
          .multiply(new THREE.Matrix4().makeTranslation(radius*ratio, 0, radius+.46));
        posts.push(post);
        pools.push(post.clone().multiply(new THREE.Matrix4().makeTranslation(0,.008,-.6))
          .multiply(new THREE.Matrix4().makeRotationX(-Math.PI/2)));
      }
    }
    return { posts, pools };
  }, [radius]);
  return (
    <>
      {district && <MedianLamps brightness={brightness} />}
      <Instances matrices={posts} geometry={lamp.frame}>
        <meshStandardMaterial vertexColors metalness={.32} roughness={.72} />
      </Instances>
      <Instances matrices={posts} geometry={lamp.lenses}>
        <LensMaterial brightness={brightness} />
      </Instances>
      {brightness > 0 && <Instances matrices={pools}>
        <planeGeometry args={[11,8]} />
        <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending}
          uniforms={uniforms}
          vertexShader={`
            varying vec2 v;
            void main() {
              v = uv-.5;
              gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
            }
          `}
          fragmentShader={`
            uniform float strength;
            varying vec2 v;
            void main() {
              float r = length(v);
              gl_FragColor = vec4(1.,.64,.28,strength*.21*pow(max(0.,1.-r*2.),2.));
            }
          `} />
      </Instances>}
    </>
  );
}

export default function ParkingDistrict({ radius, district }: { radius: number; district?: boolean }) {
  const weather = useDrivingEnvironment();
  const light = useMemo(() => getLighting(weather), [weather]);
  const uniforms = useMemo(() => ({
    facades: { value: districtAtlas() }, fill: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sun: { value: new THREE.Vector3() }, sunlight: { value: new THREE.Color() },
    haze: { value: new THREE.Color() }, lights: { value: 0 }, visibility: { value: 0 },
  }), []);
  useLayoutEffect(() => {
    uniforms.sun.value.set(...light.sun).normalize();
    uniforms.sunlight.value.set(light.key).multiplyScalar(light.power*.32);
    uniforms.fill.value.set(light.fill).multiplyScalar(light.ambient*.49);
    uniforms.horizon.value.set(light.horizon);
    uniforms.haze.value.set(light.haze);
    uniforms.lights.value = light.windows;
    uniforms.visibility.value = light.distance;
  }, [light, uniforms]);
  const { matrices, geometry } = useMemo(() => districtBlocks(radius), [radius]);
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => () => uniforms.facades.value.dispose(), [uniforms]);
  return (
    <>
      <Instances matrices={matrices} geometry={geometry}>
        <shaderMaterial vertexShader={facadeVertex} fragmentShader={facadeFragment}
          uniforms={uniforms} />
      </Instances>
      <StreetFront radius={radius} />
      <PerimeterLamps radius={radius} district={district} brightness={light.windows} />
    </>
  );
}
