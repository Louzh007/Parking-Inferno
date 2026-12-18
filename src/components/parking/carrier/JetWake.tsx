import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { jetWakeStart, jetWakeStrength, type DeckFlight } from "../../../config/drivingChallenges";
import { DETAIL_LAYER } from "../sceneLayers";
import { turbulence } from "../windField";

// World-space ribbons travel down the runway, along -Z. Rotate only their
// width around this axis to keep the spray visible from low and high cameras.
const flow = /* glsl */ `
  uniform float originZ, age, strength;
  varying vec2 coord;
  varying float depth, seed;
  float hash(float n) { return fract(sin(n*37.31+19.27)*43758.5453); }
  vec3 stream(float id, float lengthZ, float width) {
    seed = hash(id+3.7);
    float speed = 24. + 14.*hash(id+8.2);
    float distanceZ = speed * age * (1.-.19*age);
    float height = hash(id+12.4);
    vec3 p = vec3((hash(id+2.)-.5)*20., .09+7.2*height*height,
                  originZ + 2. + 25.*hash(id+6.4) - distanceZ);
    vec2 toEye = cameraPosition.xy - p.xy;
    vec2 across = vec2(-toEye.y,toEye.x) / max(.001,length(toEye));
    p.xy += across * position.y * width;
    p.z -= position.x * lengthZ;
    vec4 mv = viewMatrix * vec4(p,1.);
    depth = -mv.z;
    coord = uv;
    gl_Position = projectionMatrix * mv;
    return p;
  }
`;
const visibility = /* glsl */ `
  uniform float strength;
  varying vec2 coord;
  varying float depth, seed;
  float visibility() {
    return strength * smoothstep(.95,2.9,depth) * (1.-smoothstep(13.,32.,depth));
  }
`;

const mistVertex = flow + /* glsl */ `
  varying float height;
  void main() {
    float id = float(gl_InstanceID);
    height = stream(id, 6. + 9.*hash(id+9.), .65 + 2.1*hash(id+1.7)).y;
  }
`;

const mistFragment = visibility + /* glsl */ `
  uniform float age;
  uniform sampler2D field;
  varying float height;
  void main() {
    vec2 p = coord - .5;
    vec2 uv = vec2(p.x*.83-age*.32, p.y*.44) + seed*9.;
    float eddy = texture2D(field,uv).r - .5;
    p.y += eddy*.28;
    float body = max(0., 1.-dot(p,p)*4.);
    float wisps = texture2D(field, vec2(uv.x*.63, p.y*2.5 + seed)).r;
    float filaments = texture2D(field, vec2(uv.x, p.y*7. + wisps*.23)).r;
    float fog = smoothstep(.28,.86,.6*wisps+.4*filaments+eddy*.32);
    float alpha = body*body * (.03+.27*fog) * visibility() * smoothstep(.0,.15,height);
    gl_FragColor = vec4(mix(vec3(.38,.53,.65),vec3(1.,1.09,1.15),wisps),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const sprayVertex = flow + /* glsl */ `
  void main() {
    float id = float(gl_InstanceID) + 741.;
    float size = hash(id+7.);
    stream(id, (.07+.85*size*size)*(1.-.46*age), .009+.019*size);
  }
`;
const sprayFragment = visibility + /* glsl */ `
  void main() {
    float width = 1.-abs(coord.y*2.-1.);
    float tail = smoothstep(.0,.86,coord.x) * (1.-smoothstep(.86,1.,coord.x));
    vec3 color = mix(vec3(.79,1.,1.17),vec3(2.6,2.85,3.),seed);
    gl_FragColor = vec4(color,width*tail*visibility()*.68);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function JetWake({ flight, carRef }: {
  flight: RefObject<DeckFlight>;
  carRef: RefObject<THREE.Group | null>;
}) {
  const group = useRef<THREE.Group>(null);
  const start = useRef<number | null>(null);
  const car = useMemo(() => new THREE.Vector3(), []);
  const uniforms = useMemo(() => ({
    field: { value: turbulence() }, originZ: { value: 0 },
    age: { value: 0 }, strength: { value: 0 },
  }), []);
  useEffect(() => () => uniforms.field.value.dispose(), [uniforms]);
  useFrame(() => {
    if (!group.current) return;
    const jet = flight.current;
    if (jet.travel === 0) start.current = null;
    // Lock the trigger and origin for this pass, even if the driver pulls out.
    if (start.current === null && jet.travel > 0 && jet.z > -100 && carRef.current) {
      carRef.current.getWorldPosition(car);
      start.current = jetWakeStart(jet, car.z);
      uniforms.originZ.value = car.z;
    }
    const age = start.current === null ? 0 : jet.travel - start.current;
    uniforms.age.value = age;
    uniforms.strength.value = jetWakeStrength(age);
    group.current.visible = uniforms.strength.value > .001;
  });

  return <group name="jet-wake" ref={group} visible={false}>
    <instancedMesh args={[undefined,undefined,115]} frustumCulled={false} layers-mask={1 << DETAIL_LAYER} renderOrder={101}>
      <planeGeometry />
      <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
        vertexShader={mistVertex} fragmentShader={mistFragment} />
    </instancedMesh>
    <instancedMesh args={[undefined,undefined,1650]} frustumCulled={false}
      layers-mask={1 << DETAIL_LAYER} renderOrder={102}>
      <planeGeometry />
      <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
        vertexShader={sprayVertex} fragmentShader={sprayFragment} />
    </instancedMesh>
  </group>;
}
