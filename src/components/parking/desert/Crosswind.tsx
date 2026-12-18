import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SAND_PERIOD, sandGust } from "../../../config/drivingChallenges";
import { getLighting, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SandVolume } from "./SandVolume";
import { DETAIL_LAYER } from "../sceneLayers";

// A single line batch of curved, branching stems. No physics body for dry brush.
function brush() {
  const segments: number[] = [];
  const tip = new THREE.Vector3(), root = new THREE.Vector3();
  const axis = new THREE.Vector3(0,1,0);
  for (let i=0; i<172; i++) {
    tip.setFromSphericalCoords(.21 + Math.random()*.11, Math.acos(2*Math.random()-1), i*2.4);
    root.copy(tip).multiplyScalar(.64).applyAxisAngle(axis, .62);
    segments.push(0,0,0, ...root, ...root, ...tip);
    tip.y *= .55;
    segments.push(...root, ...tip);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(segments, 3));
  return geometry;
}

// World-space streaks use the same +X gust direction as the brush. Fading
// distant grains keeps the spray concentrated around the viewer at peak wind.
const grainVertex = /* glsl */ `
  uniform float time, density;
  varying float strength;
  varying float shade;
  void main() {
    float tail = float(gl_VertexID % 2);
    float speed = 10.+position.y*12.;
    vec3 p = position;
    p.x = mod(position.x*56.+time*speed,56.)-28. - speed*.012*tail;
    p.y = .06 + 14.*p.y*p.y;
    p.z = 56.*(p.z-.5);
    vec4 mv = modelViewMatrix * vec4(p,1.);
    gl_Position = projectionMatrix * mv;
    strength = smoothstep(.0,.33,density) * (.78-.53*tail)
      * smoothstep(.86,1.45,-mv.z) * (1.-smoothstep(4.,14.,-mv.z));
    shade = mix(.13,2.42,step(.36,fract(position.x*83.)));
  }
`;

export function Crosswind({clock}: { clock: RefObject<number> }) {
  const scene = useThree(state => state.scene);
  const {period,rain} = useDrivingEnvironment();
  const {sun, haze, distance} = useMemo(() => getLighting({period,rain},"desert"),[period,rain]);
  const clearColor = useMemo(() => new THREE.Color(haze),[haze]);
  const clearNear = rain ? 8 : 14;
  const twigs = useMemo(brush, []);
  const brushRef = useRef<THREE.LineSegments>(null);
  const storm = useRef<THREE.Group>(null);
  const uniforms = useMemo(() => ({
    time: {value:0}, density: {value:0},
    sand: {value:new THREE.Color()}, sun:{value:new THREE.Vector3()},
  }), []);
  const seeds = useMemo(() => {
    const points = new Float32Array(6*7800);
    for (let i=0; i<points.length; i+=6) {
      for (let j=0;j<3;j++) points[i+j]=points[i+j+3]=Math.random();
    }
    return points;
  }, []);
  useEffect(() => () => {
    twigs.dispose();
  }, [twigs]);
  useLayoutEffect(() => {
    uniforms.sun.value.set(...sun).normalize();
    uniforms.sand.value.set({dawn:"#da9665",day:"#e6ae77",dusk:"#c9804c",night:"#59423a"}[period])
      .multiplyScalar(rain ? .64 : 1);
    return () => {
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(clearColor);
        scene.fog.near = clearNear;
        scene.fog.far = distance;
      }
    };
  }, [scene,sun,period,rain,uniforms,clearColor,clearNear,distance]);
  useFrame(() => {
    const t = clock.current % SAND_PERIOD;
    const gust = sandGust(t);
    uniforms.time.value = t;
    uniforms.density.value = gust;
    if (storm.current) storm.current.visible = gust > .001;
    if (scene.fog instanceof THREE.Fog) {
      const fog = scene.fog;
      const visibility = 1 - THREE.MathUtils.smoothstep(gust,.4,1);
      fog.near = THREE.MathUtils.lerp(.82, clearNear, visibility);
      fog.far = THREE.MathUtils.lerp(1.72, distance, visibility);
      fog.color.copy(clearColor).lerp(uniforms.sand.value,Math.min(1, gust*2.5));
    }
    if (brushRef.current) {
      // The first brush rolls through before the sand wall envelops the car.
      const x = t < 7 ? (t-3.84)*5.6 : (t-10.45)*4.85;
      brushRef.current.visible = Math.abs(x) < 11.15;
      brushRef.current.position.set(x, .28 + .22*Math.abs(Math.sin(x*2.7)), (t<7?4.28:5.64) + .27*Math.sin(x));
      brushRef.current.rotation.set(x*.53, x*.24, -x/.29);
    }
  });
  return <>
    <lineSegments ref={brushRef} geometry={twigs} layers-mask={1 << DETAIL_LAYER}>
      <lineBasicMaterial color={period === "night" ? "#705038" : "#74431c"} />
    </lineSegments>
    <group ref={storm}>
      <SandVolume gust={uniforms} />
      <lineSegments frustumCulled={false} layers-mask={1 << DETAIL_LAYER} renderOrder={102}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[seeds,3]} /></bufferGeometry>
        <shaderMaterial transparent depthWrite={false} uniforms={uniforms} vertexShader={grainVertex}
          fragmentShader={`
            uniform vec3 sand;
            varying float strength;
            varying float shade;
            void main() {
              gl_FragColor = vec4(sand*shade,strength);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`} />
      </lineSegments>
    </group>
  </>;
}
