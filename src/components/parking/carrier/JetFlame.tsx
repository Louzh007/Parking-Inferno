import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { DeckFlight } from "../../../config/drivingChallenges";

// Integrate both plumes inside a small box in the moving mesh's local space.
// Only pixels covering the exhaust run this shader, including in the mirrors.
const vertex = /* glsl */ `
  varying vec3 local, eye;
  void main() {
    local = position;
    eye = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
const plume = /* glsl */ `
  varying vec3 local, eye;
  uniform float time, power;
  void main() {
    vec3 ray = normalize(local-eye);
    vec3 direction = step(vec3(0.),ray)*2.-1.;
    vec3 exitDist = (vec3(.55,.37,1.75)-direction*local) / max(abs(ray),vec3(.00001));
    float ds = min(exitDist.x,min(exitDist.y,exitDist.z))/16.;
    vec3 light = vec3(0.);
    for (int i=0;i<16;i++) {
      vec3 p = local+ray*(float(i)+.5)*ds;
      float z = 1.75-p.z;
      float side = sign(p.x);
      float u = z / (.84+power*2.37);
      float wave = sin(z*18.-time*44.+side*1.7);
      float cell = cos(z*13.5+wave*.31);
      vec2 delta = vec2(abs(p.x)-.151,p.y);
      delta += u*vec2(.019*wave,.032*sin(z*10.-time*34.+side));
      float width = .094*(1.+.15*cell+.065*wave)*(1.-.49*u);
      float r2 = dot(delta,delta)/max(.0002,width*width);
      float core = exp(-r2*1.6)*(1.+.52*cell);
      float sheath = exp(-r2*.46);
      float mist = exp(-r2*.13);
      float fade = 1.-smoothstep(.35,1.,u+.05*wave);
      vec3 hot = mix(vec3(9.,19.,32.),vec3(13.,3.4,.6),smoothstep(.09,.53,u));
      vec3 edge = mix(vec3(.09,.83,6.),vec3(3.6,.38,.04),smoothstep(.04,.47,u));
      light += (hot*core*(1.-smoothstep(.12,.74,u)) + edge*(sheath+.13*mist))*fade;
    }
    gl_FragColor = vec4(light*ds*5.5*power,1.);
  }
`;

const spill = /* glsl */ `
  varying vec3 local;
  uniform float power, ground;
  void main() {
    float d = local.x*local.x*1.45 + local.y*local.y*.4;
    vec3 color = mix(vec3(.14,.37,1.),vec3(1.,.21,.05),smoothstep(-.75,.8,local.y));
    gl_FragColor = vec4(color*exp(-d)*power*ground*.68,1.);
  }
`;

export default function JetFlame({ flight, scale }: { flight: React.RefObject<DeckFlight>; scale: number }) {
  const reflection = useRef<THREE.Mesh>(null);
  const uniforms = useMemo(()=>({time:{value:0},power:{value:0},ground:{value:1}}),[]);
  useFrame(()=>{
    const {travel: time,y,pitch,z} = flight.current;
    if (!time || z <= -200) return;
    uniforms.time.value = time;
    uniforms.power.value = (.94+.04*Math.sin(time*41)+.02*Math.sin(time*83))
      * THREE.MathUtils.smoothstep(time,0,.63);
    // Keep the reflected patch on the deck as the aircraft starts climbing.
    const patch = reflection.current;
    if (!patch) return;
    patch.visible = y < 1.2;
    if (patch.visible) {
      uniforms.ground.value = 1-THREE.MathUtils.smoothstep(y,0,1.2);
      const h = .012-y/scale;
      patch.position.set(0,h*Math.cos(pitch)+3.62*Math.sin(pitch),h*Math.sin(pitch)-3.62*Math.cos(pitch));
      patch.rotation.x = pitch-Math.PI/2;
    }
  });
  return <>
    <mesh position={[0,.766,-4.265]}>
      <boxGeometry args={[1.1,.74,3.5]} />
      <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={plume}
        transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </mesh>
    <mesh ref={reflection}>
      <planeGeometry args={[4.6,7.8]} />
      <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={spill}
        transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </mesh>
  </>;
}
