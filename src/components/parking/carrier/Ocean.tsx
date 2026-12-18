import { deckRoll } from "../../../config/drivingChallenges";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SCENERY_LAYER } from "../sceneLayers";

// Bake seamless, band-limited chop once. RG stores the slope, B the height,
// A a finer pattern of bubbles. The mip chain keeps the horizon stable.
function seaTexture() {
  const n = 256;
  const field = new Float32Array(n*n);
  const data = new Uint8Array(n*n*4);
  let seed = 1523;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const smooth = (x:number) => x*x*(3-2*x);
  const encode = (x:number) => Math.min(255, Math.max(0, 128+x));
  for (let k=8; k<=128; k*=2) {
    const noise = Float32Array.from({ length:k*k }, () => rand()-.5);
    const gain = (8/k)**.65;
    for (let y=0; y<n; y++) {
      const row = Math.floor(y*k/n);
      const sy = smooth(y*k/n-row);
      const next = (row+1)%k;
      for (let x=0; x<n; x++) {
        const col = Math.floor(x*k/n);
        const sx = smooth(x*k/n-col);
        const right = (col+1)%k;
        const i = y*n+x;
        const a = noise[row*k+col]*(1-sx)+noise[row*k+right]*sx;
        const b = noise[next*k+col]*(1-sx)+noise[next*k+right]*sx;
        const v = a*(1-sy)+b*sy;
        field[i] += gain*v;
        if (k===128) data[i*4+3] = encode(v*255);
      }
    }
  }
  for (let i=0;i<field.length;i++) {
    const row = i-i%n;
    data[4*i] = encode((field[row+(i+1)%n]-field[row+(i+n-1)%n])*520);
    data[4*i+1] = encode((field[(i+n)%field.length]-field[(i+field.length-n)%field.length])*520);
    data[4*i+2] = encode(field[i]*161);
  }
  const map = new THREE.DataTexture(data,n,n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const vertex = /* glsl */ `
  uniform float time, roll;
  varying vec3 point;
  varying vec2 swell;
  void main(){
    // Concentrate the wave grid around the hull, stretch its outer rows to infinity.
    vec2 uvGrid = position.xy;
    vec2 p = uvGrid*100. + sign(uvGrid)*1800.*pow(max(abs(uvGrid)-.72,0.)/.28,vec2(4.));
    vec2 q = p-vec2(0.,time*2.25);
    float a = dot(q,vec2(.18,.39)) - .52*time;
    float b = dot(q,vec2(-.39,.62)) - .91*time;
    float c = dot(q,vec2(.7,.32)) + .77*time;
    float height = .18*sin(a)+.096*sin(b)+.055*sin(c);
    swell = vec2(.032,.070)*cos(a)+vec2(-.037,.060)*cos(b)+vec2(.039,.018)*cos(c);
    float fade = 1.-smoothstep(58.,125.,length(p));
    swell *= fade;
    point = vec3(p.x,-7.+height*fade - p.x*roll,p.y);
    gl_Position = projectionMatrix*viewMatrix*vec4(point,1.);
    // The side mirrors have a short far clip. Keep the distant water above the sky.
    gl_Position.z = min(gl_Position.z,gl_Position.w*.999999);
  }
`;

const fragment = /* glsl */ `
  varying vec3 point;
  varying vec2 swell;
  uniform float time, power, light, rain;
  uniform vec3 haze, sky, horizon, sun, key;
  uniform sampler2D sea;
  void main(){
    vec3 view = cameraPosition-point;
    float dist = length(view);
    view /= dist;
    vec2 p = point.xz;
    vec2 q = p-vec2(0.,time*2.25);
    vec4 a = texture2D(sea, q*vec2(.023,.044)+time*vec2(.007,-.019))-.5;
    vec4 b = texture2D(sea, q.yx*vec2(.159,.076)-time*vec2(.028,.015)+a.rg*.018)-.5;
    vec4 c = texture2D(sea, q*vec2(.29,.46)+time*vec2(-.043,.017))-.5;
    vec2 slope = swell + a.xy*vec2(.25,.39) + b.yx*.22 + c.xy*(.12+rain*.09);
    vec3 normal = normalize(vec3(-slope.x,1.,-slope.y));
    vec3 reflection = reflect(-view,normal);
    float fresnel = .045+.76*pow(1.-clamp(dot(view,normal),0.,1.),4.);
    vec3 clouds = mix(horizon,sky,smoothstep(-.03,.69,abs(reflection.y)));
    vec3 depth = vec3(.012,.068,.125)*light*(.86+.63*a.z+.4*b.z+.16*c.z);
    vec3 color = mix(depth,clouds,fresnel*.75);
    float spec = clamp(dot(reflection,sun),0.,1.);
    color += key*power*(.14*pow(spec,34.)+1.9*pow(spec,310.));

    // A bow wave splits into two streaks, then curls into the broad stern wake.
    float side = abs(p.x);
    float trail = p.y+75.;
    float stern = max(p.y-52.,0.);
    vec4 froth = texture2D(sea,(q+1.63*a.xy+.43*b.xy)*vec2(.16,.064))-.5;
    float churn = a.z+.58*b.z+.30*c.z;
    float lateral = side+.86*sin(q.y*.51+a.z*2.2)+2.8*churn+.62*froth.z;
    float bow = lateral - (11.+.367*trail);
    float drift = lateral - (20.+.58*trail+1.6*sin(.16*q.y));
    float wash = lateral - (7.2+.025*trail+.12*stern);
    float outer = (1.-smoothstep(.3,3.45,abs(bow)))*.79
                 +(1.-smoothstep(.2,1.6,abs(bow+4.4)))*.39;
    outer = max(outer,.77*(1.-smoothstep(.7,4.5,abs(drift)))+
                       .32*(1.-smoothstep(.6,2.5,abs(drift+5.4))));
    float inner = (1.-smoothstep(-1.3,4.8,wash))*(.81+.17*sin(1.38*wash+.54*q.y));
    inner += .47*(1.-smoothstep(.2,1.88,abs(wash-4.7)));
    float aft = smoothstep(44.,57.,p.y)*(1.-smoothstep(88.,255.,p.y));
    inner *= mix(1.,.6+.22*cos(.77*lateral),aft);
    float energy = max(inner,outer)*smoothstep(-4.,11.,trail)*(1.-smoothstep(105.,253.,p.y));
    float lace = .57*froth.z+.37*b.z+.34*c.z+.33*froth.a+.28*a.a;
    float foam = smoothstep(.49,1.18,energy+lace)*(.63+.46*froth.z);
    float wind = .16*smoothstep(.49,.81,a.z+b.z*.7+c.z*.4);
    color += vec3(.022,.107,.129)*light*energy;
    color = mix(color,vec3(.69,.9,1.)*light,max(foam,wind));
    float mist = (1.-exp(-dist*mix(.0025,.021,rain))) * .79;
    gl_FragColor=vec4(mix(color,haze,mist),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function Ocean({timer}: {timer: React.RefObject<number>}) {
  const weather = useDrivingEnvironment();
  const uniforms = useMemo(()=>({
    roll:{value:0}, sea:{value:seaTexture()}, time:{value:0}, power:{value:0}, light:{value:1}, rain:{value:0},
    sky:{value:new THREE.Color()}, horizon:{value:new THREE.Color()}, haze:{value:new THREE.Color()},
    sun:{value:new THREE.Vector3()}, key:{value:new THREE.Color()},
  }),[]);
  useLayoutEffect(()=>{
    const env = getLighting(weather,"carrier");
    for (const name of ["sky","horizon","haze","key"] as const) uniforms[name].value.set(env[name]);
    uniforms.sun.value.set(...env.sun).normalize();
    uniforms.power.value = weather.rain ? .05 : env.power;
    uniforms.light.value = {day:1.1,dawn:.75,dusk:.36,night:.085}[weather.period]*(weather.rain ? .74 : 1);
    uniforms.rain.value = Number(weather.rain);
  },[uniforms,weather]);
  useFrame(({clock})=>{ uniforms.time.value = clock.elapsedTime; uniforms.roll.value = deckRoll(timer.current); });
  useEffect(()=>()=>uniforms.sea.value.dispose(),[uniforms]);
  return <mesh name="open-ocean" renderOrder={90} layers-mask={1<<SCENERY_LAYER} frustumCulled={false}>
    <planeGeometry args={[2,2,128,144]} />
    <shaderMaterial uniforms={uniforms} side={THREE.BackSide} vertexShader={vertex} fragmentShader={fragment} />
  </mesh>;
}
