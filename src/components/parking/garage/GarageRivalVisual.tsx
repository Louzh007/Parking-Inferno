import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getParkedCarMaterial, PASSENGER_CAR_PACK } from "../parkedCarMaterials";
import { parkedCarShadow } from "../parkedCarCollider";
import { parkedCarContact } from "../parkedCarContact";

export type RivalSignals = { turn: -1 | 0 | 1; braking: boolean };

function makeCompact(source: THREE.Object3D) {
  const model = source.clone(true);
  const lights = new THREE.Vector2();
  const lenses: THREE.Material[] = [];
  model.traverse(part => {
    if (!(part instanceof THREE.Mesh)) return;
    part.receiveShadow = true;
    if (part.material.name !== "passenger_optics") {
      part.material = getParkedCarMaterial(part.material, "#ffad19");
      return;
    }
    // 只有对手车的灯组响应信号，不能修改其他 compact 共用的 GLB 材质。
    const lens: THREE.MeshStandardMaterial = part.material.clone();
    lenses.push(lens);
    part.material = lens;
    lens.onBeforeCompile = shader => {
      shader.uniforms.rivalSignals = { value: lights };
      shader.vertexShader = "varying vec3 lampPos;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\nlampPos = position;");
      // 原模型车头 +Z，左侧 +X。侧灯位于 z≈.85，前灯在 z>1.4，尾灯在 z<0。
      shader.fragmentShader = "varying vec3 lampPos; uniform vec2 rivalSignals;\n" +
        shader.fragmentShader.replace("#include <emissivemap_fragment>", `
          #include <emissivemap_fragment>
          bool tail = lampPos.z < 0.;
          bool indicator = tail ? lampPos.y > .82 : lampPos.z < 1.5;
          if (indicator && lampPos.x * rivalSignals.x > 0.) {
            totalEmissiveRadiance = vec3(17., 6., .02);
          } else if (tail) {
            totalEmissiveRadiance = vec3(1., .006, .002) * mix(1.5, 14., rivalSignals.y);
          } else if (lampPos.z > 1.4) {
            totalEmissiveRadiance = vec3(9., 10., 12.);
          }
        `);
    };
  });
  model.add(parkedCarShadow(source), parkedCarContact(source));
  return { model, lights, lenses };
}

export default function GarageRivalVisual({ signals }: { signals: RefObject<RivalSignals> }) {
  const { scene } = useGLTF(PASSENGER_CAR_PACK, "./draco/");
  const car = useMemo(() => makeCompact(scene.getObjectByName("compact")!), [scene]);
  useEffect(() => () => car.lenses.forEach(material => material.dispose()), [car]);
  const blink = useRef(0);
  useFrame((_, dt) => {
    const { turn, braking } = signals.current;
    blink.current = turn ? (blink.current + dt) % .68 : 0;
    car.lights.set(blink.current < .34 ? turn : 0, Number(braking));
  });

  return <>
    <primitive object={car.model} rotation-y={Math.PI / 2} scale={.5} />
    {/* 一张贴地平面绘制两束近光，避免增加全场景实时灯。 */}
    <mesh position={[2.1, .009, 0]} rotation-x={-Math.PI / 2} raycast={() => null}>
      <planeGeometry args={[2.6, 2.6]} />
      <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending}
        vertexShader={`varying vec2 v;
          void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`}
        fragmentShader={`varying vec2 v;
          void main(){
            float d = (abs(v.y - .5) - .1) / (.035 + v.x * .22);
            float beam = exp(-d*d) * smoothstep(0., .14, v.x) * (1. - smoothstep(.15, 1., v.x));
            gl_FragColor = vec4(.82, .91, 1., .28 * beam);
          }`} />
    </mesh>
  </>;
}
