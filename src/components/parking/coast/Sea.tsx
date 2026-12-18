import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { sailingYacht } from "./sailingYacht";
import Whale from "./Whale";
import {
  LANDING, NOSE_ENTRY, NOSE_X, SEA_HEIGHT, SPLASH_X, TAIL_ENTRY, TAIL_X,
  TAKEOFF, WAKE_X, WHALE_X, WHALE_Z,
} from "../../../config/coastBreach";

// A periodic slope and height field shared by the swell and smaller wave bands.
// The mip chain filters distant ripples instead of letting them sparkle on every frame.
function waveField() {
  const side = 256;
  const bytes = new Uint8Array(side * side * 4);
  let seed = 893;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const waves = Array.from({length: 22}, () => ({
    x: Math.round(rand()*16-8), z: Math.round(rand()*18+1), phase: rand()*6.28,
  }));
  for (let i=0; i<side*side; i++) {
    const x=(i%side)*2*Math.PI/side, z=Math.floor(i/side)*2*Math.PI/side;
    let u=0,v=0,h=0;
    for (const w of waves) {
      const phase=x*w.x+z*w.z+w.phase;
      const slope=Math.cos(phase)/Math.hypot(w.x,w.z);
      u+=w.x*slope; v+=w.z*slope; h+=Math.sin(phase);
    }
    bytes.set([u*24,v*16,h*15].map(n=>THREE.MathUtils.clamp(128+n,0,255)),i*4);
    bytes[i*4+3]=255;
  }
  const map=new THREE.DataTexture(bytes,side,side);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  // Preserve gaps between whitecaps at the parking camera's grazing angle.
  map.anisotropy=4;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

const vertex = /* glsl */ `
  varying vec3 point;
  uniform float t;
  void main(){
    point=(modelMatrix*vec4(position,1.)).xyz;
    point.y += .079*sin(point.z*1.32 - t*1.24 + sin(point.x*.52))
             + .044*sin(point.x*.7 + point.z*2.33 - t*1.67);
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
  }`;

const fragment = /* glsl */ `
  varying vec3 point;
  uniform float t, sunPower, reach, brightness, breach;
  uniform vec3 haze, sky, horizon, sun, key;
  uniform sampler2D ripples;
  uniform vec2 origin;
  uniform vec4 events, centres, yacht;
  uniform float whaleX;

  float wake(vec2 d, float age, float intensity, float chop) {
    float radius = length(d*vec2(.74,1.)) + chop;
    float wash = 1.-smoothstep(.04,.9,abs(radius-age*2.75));
    float churn = 1.-smoothstep(.15,1.65,radius-1.25*age);
    float fade = smoothstep(.0,.18,age)*(1.-smoothstep(.8,2.6,age));
    return clamp((wash*.8+churn*.76)*(1.+chop),0.,1.)*fade*intensity;
  }
  void main(){
    vec3 V=cameraPosition-point;
    float dist=length(V);
    V/=dist;
    vec2 p=point.xz;
    float coast=max(0.,-p.y-14.7);
    // Long, wind-driven swells. Crossing waves break up the parallel ridges.
    vec3 swell=texture2D(ripples,p*vec2(.018,.029)-vec2(.002,.022)*t).rgb-.5;
    vec3 drift=texture2D(ripples,p*vec2(.008,.012)+vec2(.003,-.005)*t).rgb-.5;
    vec3 a=texture2D(ripples,p*vec2(.057,.089)-vec2(.013,.025)*t).rgb-.5;
    vec3 b=texture2D(ripples,p.yx*vec2(.26,.14)+vec2(-.045,.012)*t).rgb-.5;
    vec3 c=texture2D(ripples,p*vec2(.46,.79)+vec2(.021,-.071)*t).rgb-.5;
    vec2 slope=swell.xy*vec2(.16,.32)+.12*drift.xy+.33*a.xy+.16*b.yx+.075*c.xy;
    vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
    vec3 R=reflect(-V,n);
    float facing=clamp(dot(n,V),0.,1.);
    float fresnel=.05+.47*pow(1.-facing,4.);
    vec3 reflection=mix(horizon, sky, smoothstep(.0,.7,abs(R.y)));
    vec3 sea=mix(vec3(.006,.35,.38),vec3(.005,.068,.202),smoothstep(2.,31.,coast+drift.z*15.));
    vec3 color=mix(sea*brightness*(.96+swell.z*.72+a.z*.46), reflection,fresnel);
    // Gentle sun glints along the offshore crests, without another reflection pass.
    float sparkle=smoothstep(.47,.72,a.z*.52+b.z*.95+c.z*.8+abs(n.x)+.22*swell.z);
    color+=key*sunPower*.65*sparkle*smoothstep(3.,12.,coast);
    float shine=max(0.,dot(R,sun));
    color+=key*sunPower*(pow(shine,35.)*.31+pow(shine,360.)*3.4);

    // Only the tallest crests spill. Smaller ripples leave gaps in the foam.
    float height=swell.z+.38*drift.z+.32*a.z;
    float lace=.31*b.z+.24*c.z+.16*a.x;
    float whitecap=smoothstep(.36,.57,height+lace)*smoothstep(1.,7.,coast);
    whitecap*=1.-smoothstep(53.,105.,dist);
    color+=vec3(.018,.14,.155)*brightness*smoothstep(.16,.49,height);
    color=mix(color,vec3(1.42,1.65,1.74)*key*brightness,whitecap*min(1.,.86+lace));

    float crest=1.32*p.y - 1.24*t + sin(.52*p.x) + a.z;
    float edge=1.-smoothstep(.1,1.0,coast+.63*a.z+.35*b.z);
    float breaker=smoothstep(.82,1.19,sin(crest)+.6*a.z+.49*b.z+.36*c.z);
    float foam=max(edge,breaker*(1.-smoothstep(1.,8.,coast)));
    // Wake and hull shadow share the sea's existing ripple samples.
    vec2 offset=p-yacht.xy;
    if (dot(offset,offset)<81.) {
      vec2 hull=vec2(dot(offset,yacht.zw),dot(offset,vec2(-yacht.w,yacht.z)));
      float chop=.42*b.z+.32*c.y;
      float shade=1.-smoothstep(.23,1.,length(hull*vec2(.36,.79))+chop);
      color*=1.-.52*shade;
      float age=2.1-hull.x;
      float width=min(.79,.52*age)+.15*age;
      float wash=1.-smoothstep(.03,.38,abs(abs(hull.y)-width+chop));
      float churn=smoothstep(3.7,4.4,age)*(1.-smoothstep(.12,1.1,abs(hull.y)+chop));
      float trail=smoothstep(0.,.6,age)*(1.-smoothstep(2.,9.,age));
      foam=max(foam,clamp((wash+.62*churn)*trail*(.63+chop),0.,1.));
    }
    vec2 local=p-origin;
    if(breach>events.x && breach<events.y+2.6 && abs(local.y)<9.) {
      float chop = .78*b.z+.51*c.y;
      vec2 shadow=local-vec2(whaleX,0.);
      float shade=1.-smoothstep(.0,1.,length(shadow*vec2(.22,.48))+.5*chop);
      color*=1.-.38*shade*(1.-smoothstep(events.y,events.y+.9,breach));
      foam=max(foam,wake(local-vec2(centres.x,0.),breach-events.x,.84,chop));
      foam=max(foam,wake(local-vec2(centres.y,0.),breach-events.y,1.,chop));
      foam=max(foam,wake(local-vec2(centres.z,0.),breach-events.z,.48,chop));
      foam=max(foam,wake(local-vec2(centres.w,0.),breach-events.w,.55,chop));
    }
    color=mix(color,vec3(.9,.98,1.)*brightness,foam*.85);
    float mist=smoothstep(10.,reach*1.55,dist);
    gl_FragColor=vec4(mix(color,haze,mist*.85),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export default function Sea({ celebrating }: { celebrating: boolean }) {
  const weather=useDrivingEnvironment();
  const boat=useRef<THREE.Mesh>(null);
  const geometry=useMemo(sailingYacht,[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  const uniforms=useMemo(()=>({
    yacht:{value:new THREE.Vector4()},
    origin:{value:new THREE.Vector2(WHALE_X,WHALE_Z)},whaleX:{value:0},
    events:{value:new THREE.Vector4(TAKEOFF,LANDING,NOSE_ENTRY,TAIL_ENTRY)},
    centres:{value:new THREE.Vector4(WAKE_X,SPLASH_X,NOSE_X,TAIL_X)},
    t:{value:0},breach:{value:0},ripples:{value:waveField()},sunPower:{value:1},brightness:{value:1},reach:{value:96},
    sky:{value:new THREE.Color()},horizon:{value:new THREE.Color()},haze:{value:new THREE.Color()},
    sun:{value:new THREE.Vector3()},key:{value:new THREE.Color()},
  }),[]);
  useEffect(()=>()=>uniforms.ripples.value.dispose(),[uniforms]);
  useLayoutEffect(()=>{
    const light=getLighting(weather,"coast");
    for(const k of ["sky","haze","horizon","key"] as const) uniforms[k].value.set(light[k]);
    uniforms.sun.value.set(...light.sun).normalize();
    uniforms.sunPower.value=weather.rain ? .04 : light.power*.62;
    uniforms.brightness.value=weather.period==="night" ? .13 : weather.rain ? .52 : .95;
    uniforms.reach.value=light.distance;
  },[uniforms,weather]);
  useFrame(({clock})=>{
    const t=clock.elapsedTime;
    uniforms.t.value=t;
    if (!boat.current) return;
    // Stay east of the entire breach and spray, even on the return leg.
    const a=.042*t-.85;
    const x=27+10*Math.sin(a), z=-47+6*Math.cos(a);
    const yaw=Math.atan2(6*Math.sin(a),10*Math.cos(a));
    const heave=.079*Math.sin(z*1.32-t*1.24+Math.sin(x*.52))+.044*Math.sin(x*.7+z*2.33-t*1.67);
    boat.current.position.set(x,SEA_HEIGHT+heave*.65,z);
    boat.current.rotation.set(.065+.025*Math.sin(t*1.24),yaw,.02*Math.sin(t*1.67),"YXZ");
    uniforms.yacht.value.set(x,z,Math.cos(yaw),-Math.sin(yaw));
  });
  return <>
    <mesh position={[0,SEA_HEIGHT,-164.55]} rotation-x={-Math.PI/2}>
      <planeGeometry args={[600,300,96,180]} />
      <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} />
    </mesh>
    <mesh ref={boat} geometry={geometry}>
      <meshLambertMaterial side={THREE.DoubleSide} vertexColors />
    </mesh>
    <Whale celebrating={celebrating} elapsed={uniforms.breach} whaleX={uniforms.whaleX} />
  </>;
}
