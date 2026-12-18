import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SCENERY_LAYER } from "../sceneLayers";

// Each texel stores linear window emission in RGB and unlit facade detail in A.
// A mip chain keeps the lights from flickering when they become subpixel.
function officeTexture() {
  const side = 512, pixels = new Uint8Array(side * side * 4);
  let seed = 131;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tints = [[1, .74, .42], [.75,.91,1], [1,.93,.72], [.55,.77,1], [1,.58,.31]];
  for (let floor=0; floor<64; floor++) {
    const occupancy = .06 + .61 * rand() ** 2;
    let tint = tints[0], light = 0;
    for (let bay=0; bay<64; bay++) {
      if (!bay || rand()<.63) {
        tint = tints[Math.floor(rand()*tints.length)];
        light = rand()<occupancy ? .08 + .92*rand()**2 : 0;
      }
      const blind = rand()<.25 ? 3 : 1;
      const glass = .31+rand()*.21;
      for (let y=0; y<8; y++) for (let x=0; x<8; x++) {
        const i = 4*((8*floor+y)*side+bay*8+x);
        const pane = x>0 && y>0 && y<6;
        const brightness = pane ? light*(x===4?.42:1)*(y<blind?.18:y===5?1:.76) : 0;
        for (let c=0;c<3;c++) pixels[i+c]=255*tint[c]*brightness;
        pixels[i+3] = 255*(pane ? glass : (y===7?.93:.68));
      }
    }
  }
  const map = new THREE.DataTexture(pixels,side,side);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// Fixed blocks on a nine-metre grid. Street level is 29 game units below the car.
// One indexed draw includes the shadowed roofs, mechanical floors and lane lights.
function skyline() {
  const xyz:number[] = [], uv:number[] = [], colors:number[] = [], indices:number[] = [];
  let seed = 7701;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const cube = new THREE.BoxGeometry();
  const { position, normal, uv: tex } = cube.attributes;
  const tint = new THREE.Color();
  const plain=0, office=1, crown=2, beacon=3, road=4;
  function box(x:number, y:number, z:number, w:number, h:number, d:number, color:number, kind=plain, bay=.52) {
    const k = xyz.length / 3;
    const u = Math.floor(64*rand()), v = Math.floor(64*rand());
    tint.setHex(color);
    for (let i=0;i<position.count;i++) {
      const X = normal.getX(i), Y = normal.getY(i), Z = normal.getZ(i);
      xyz.push(x+w*position.getX(i), y+h*position.getY(i), z+d*position.getZ(i));
      const shade = Y ? 1.08 : .78+X*.17-Z*.09;
      const mode = Y && kind===office ? plain : kind;
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade,mode);
      uv.push((u+tex.getX(i)*Math.round((X?d:w)/bay))/64,
        (v+tex.getY(i)*Math.max(1,Math.round(h/.62)))/64);
    }
    for (const i of cube.index!.array) indices.push(k+i);
  }

  box(0,-29.1,0,208,.2,208,0x353c46,road);
  const palette = [0x506476,0x80878f,0x6c7584,0x586675,0x48607a,0x827e79];
  // Frame the crane without obscuring the long view down the valley behind it.
  for (let i=-11;i<=11;i++) for (let j=-11;j<=11;j++) {
    const r = Math.hypot(i,j)*9;
    if (r<24 || r>99) continue;
    const x = i*9 + rand()-.5, z = j*9 + rand()-.5;
    const hero = (i===-4 && j===-2) || (i===-1 && j===-5);
    const tall = hero || (r>37 && rand()<.078);
    const top = hero ? (i===-4?3.1:2.7) : tall ? -3.6+rand()*5 : -2.2-16*rand()**1.6;
    const w = tall ? 3.75 : 3.6+rand()*2.6;
    const d = 3.8+rand()*2.25;
    const bay = .25+rand()*.17;
    const color = palette[Math.floor(rand()*palette.length)];
    box(x,(top-29)*.5,z,w,top+29,d,color,office,bay);
    box(x,top+.09,z,w+.12,.18,d+.12,0x465464);
    if (tall && (hero || i%3!==0)) {
      box(x,top+.55,z,w*.86,.82,d*.87,rand()<.6?0xb6d5ee:0xf7d6a3,crown);
      box(x,top+1.06,z,w*.91,.2,d*.92,0x536271);
      for (const sign of [-1,1]) {
        box(x+.42*w*sign,top+1.22,z+d*.43,.095,.125,.095,0xff3926,beacon);
      }
      if (!hero) {
        box(x,top+2.28,z,.09,2.42,.09,0x3b424e);
        box(x,top+3.54,z,.125,.135,.125,0xff2920,beacon);
      }
    } else if (r<63) {
      box(x+w*.13,top+.58,z-d*.11,w*.41,.87,d*.42,0x657180);
      box(x-w*.26,top+.36,z+d*.23,w*.21,.49,d*.32,0x929398);
      if (rand()<.5) box(x-w*.26,top+.71,z+d*.23,w*.16,.23,d*.19,0x3d4954);
    }
    if (r<55 || tall) {
      box(x,top-2.39,z,w+.08,.18,d+.08,0x3c4856);
      box(x,-25,z,6.75,8,6.75,0x676760,office,.52);
    }
  }
  cube.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute("facade", new THREE.Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  return geometry;
}

const vertex = /* glsl */ `
  attribute vec4 facade;
  varying vec4 building;
  varying vec2 panel;
  varying vec3 point;
  void main(){
    point=position;
    panel=uv;
    building=facade;
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
  }
`;

const fragment = /* glsl */ `
  varying vec4 building;
  varying vec2 panel;
  varying vec3 point;
  uniform vec3 haze, fill;
  uniform float power, lamps, range, time;
  uniform sampler2D floors;
  vec3 traffic(vec2 p) {
    float offset=mod(p.x,9.)-4.5;
    float lane=abs(offset);
    float marker=1.-smoothstep(.05,.16,abs(lane-.86));
    float flow=p.y+sign(offset)*time*1.26+floor(p.x/9.)*1.618;
    float car=1.-smoothstep(.05,.33,abs(mod(flow,4.7)-2.35));
    float lamp=1.-smoothstep(0.,1.8,length(vec2(lane-.89,mod(p.y,4.5)-2.25)));
    return vec3(1.,.49,.16)*(.068*lamp+.033*marker)+
      mix(vec3(1.,.075,.02),vec3(1.,.9,.63),step(0.,offset))*car*(1.-smoothstep(.06,.21,abs(lane-.34)));
  }
  void main(){
    float type=building.a;
    vec3 unlit=building.rgb*fill*power;
    vec3 light=vec3(0.);
    if (type>3.5) {
      light=traffic(point.xz)+traffic(point.zx);
    } else if (type>2.5) {
      light=building.rgb*(1.6+1.2*sin(time*2.6+point.z));
    } else if (type>1.5) {
      light=building.rgb*(.17+.27*step(.22,fract(panel.x*64.)));
    } else if(type>.5) {
      vec4 window=texture2D(floors,panel);
      unlit*=window.a;
      light=window.rgb*.79;
    }
    float dist=length(point-cameraPosition);
    float fog=smoothstep(8.,range,dist);
    float depth=smoothstep(0.,29.,-point.y);
    vec3 color=mix(unlit,haze,max(fog,depth*.32));
    color+=light*lamps*(1.-smoothstep(11.,range*1.11,dist))*(1.-.35*depth);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function SkyCity() {
  const weather = useDrivingEnvironment();
  const geometry = useMemo(skyline,[]);
  const uniforms = useMemo(()=>({
    floors:{value:officeTexture()}, haze:{value:new THREE.Color()}, fill:{value:new THREE.Color()},
    power:{value:0}, lamps:{value:0}, range:{value:0}, time:{value:0},
  }),[]);
  useLayoutEffect(()=>{
    const light = getLighting(weather,"roof");
    uniforms.haze.value.set(light.haze);
    uniforms.fill.value.set(light.fill);
    uniforms.power.value = weather.period==="night" ? .29 : weather.rain ? .56 : 1.04;
    uniforms.lamps.value = light.windows;
    uniforms.range.value = light.distance;
  },[uniforms,weather]);
  useFrame(({clock})=>{uniforms.time.value=clock.elapsedTime;});
  useEffect(()=>()=>{ geometry.dispose(); uniforms.floors.value.dispose(); },[geometry,uniforms]);
  return <mesh name="high-rise-district" geometry={geometry} layers-mask={1<<SCENERY_LAYER}>
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} />
  </mesh>;
}
