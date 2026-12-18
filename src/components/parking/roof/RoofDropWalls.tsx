import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { roofDropZones, type RoofDrop } from "../../../config/roofDrop";
import { wallMaterial } from "../concreteMaterials";

// 预警与落地扬尘共用一张地面平面。四边各留 .6，只用于尘土扩散。
const vertexShader = `
  varying vec2 p, halfSize;
  void main() {
    p = position.xy;
    halfSize = abs(p) - .6;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;
const fragmentShader = `
  varying vec2 p, halfSize;
  uniform float elapsed;
  void main() {
    vec2 q = abs(p) - halfSize;
    float edge = max(q.x, q.y);
    if (elapsed < 1.) {
      if (edge > 0.) discard;
      float stripe = smoothstep(-.14, .14, sin(16. * (p.x - p.y)));
      float border = smoothstep(-.045, -.032, edge);
      float pulse = .78 + .21 * cos(elapsed * 18.85);
      gl_FragColor = vec4(1., .016, .008, pulse * max(border, .26 + .62 * stripe));
    } else {
      float t = (elapsed - 1.) * 2.;
      float ripple = .06 * sin(11. * p.x + 7. * p.y) + .03 * cos(23. * p.x - 19. * p.y);
      float d = length(max(q, 0.)) - ripple;
      float dust = 1. - smoothstep(.0, .12 + .38 * sqrt(t), d);
      gl_FragColor = vec4(.63, .55, .45, .53 * dust * (1. - t));
    }
    #include <colorspace_fragment>
  }`;

function DropWall({ drop, zone }: { drop: RoofDrop; zone: typeof roofDropZones[number] }) {
  const [left, right, back, front, height] = zone;
  const width = right - left, depth = front - back;
  const wall = useRef<Mesh>(null);
  const mark = useRef<Mesh<PlaneGeometry, ShaderMaterial>>(null);
  useFrame(() => {
    wall.current!.visible = drop.elapsed >= .5;
    wall.current!.position.y = drop.bottom + height / 2;
    mark.current!.visible = drop.elapsed >= 0 && drop.elapsed < 1.5;
    mark.current!.material.uniforms.elapsed.value = drop.elapsed;
  }, -.01);

  return <group position={[(left + right) / 2, 0, (back + front) / 2]}>
    <mesh ref={wall} visible={false} scale={[width, height, depth]}
      material={wallMaterial} castShadow receiveShadow>
      <boxGeometry />
    </mesh>
    <mesh ref={mark} visible={false} position-y={.012} rotation-x={-Math.PI / 2} raycast={() => null}>
      <planeGeometry args={[width + 1.2, depth + 1.2]} />
      <shaderMaterial transparent depthWrite={false} uniforms={{ elapsed: { value: 0 } }}
        vertexShader={vertexShader} fragmentShader={fragmentShader} />
    </mesh>
  </group>;
}

export default function RoofDropWalls({ drop }: { drop: RoofDrop }) {
  return <>{roofDropZones.map((zone, i) => <DropWall key={i} drop={drop} zone={zone} />)}</>;
}
