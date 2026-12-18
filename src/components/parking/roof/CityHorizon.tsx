import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SCENERY_LAYER } from "../sceneLayers";

// Bake polar projections of several distant street grids. No per-frame city lights.
function avenues() {
  const w=4096, h=192;
  const image=new Uint8Array(w*h*4);
  let seed=55371;
  const random=()=>(seed=seed*16807%2147483647)/2147483647;
  const amber=[1,.48,.18], white=[.76,.89,1], pearl=[1,.83,.62];
  function dot(x:number,y:number,brightness:number,color:number[]) {
    if(y<0 || y>=h) return;
    const i=((Math.floor(x+w)%w)+Math.floor(y)*w)*4;
    for (let c=0;c<3;c++) image[i+c]=Math.min(255,image[i+c]+255*brightness*color[c]);
  }
  for (let i=0;i<16000;i++) {
    const x=random()*w,y=126-123*random()**1.5;
    const level=.018+random()**3*.29;
    dot(x,y,level,random()<.47?pearl:white);
    if (random()<.4) dot(x+1,y,level*.65,pearl);
  }
  // Draw in pairs on both sides of the street. Spacing contracts at the horizon.
  for (let i=-18;i<=18;i++) {
    const offset=i*42+17;
    for (let j=-350;j<=350;j++) {
      const along=j*1.81;
      const r=Math.hypot(along,offset);
      if (r<85) continue;
      const y=151-11800/r;
      const brightness=(.075+.19*random())*Math.min(1,120/r)*Math.min(1,Math.abs(offset)/67);
      for (let axis=0;axis<2;axis++) {
        const x=(Math.atan2(along,offset)/Math.PI*.5+.33+axis*.25)*w;
        const spread=290/r;
        dot(x,y,.13*brightness,amber);
        dot(x+spread,y,brightness,amber);
        dot(x-spread,y,brightness*.68,random()>.76?white:pearl);
      }
    }
  }
  // Add the low silhouettes beyond the last avenue.
  for(let x=0;x<w;) {
    const width=2+Math.floor(9*random());
    const top=112+Math.floor(20*random()**2);
    for(let y=87;y<top;y++) for(let dx=0;dx<width;dx++) {
      const idx=(y*w+(x+dx)%w)*4;
      const light=dx%2 && y%2 && random()<.23 ? 7+20*random() : 0;
      image[idx]=light;
      image[idx+1]=light;
      image[idx+2]=light*.87;
      image[idx+3]=26;
    }
    x+=width+Math.floor(random()*6);
  }
  const map=new THREE.DataTexture(image,w,h);
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.wrapS=THREE.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

const vertex=/* glsl */ `
  varying vec2 coord;
  void main() {
    coord=uv;
    vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
    gl_Position=clip.xyww;
  }`;
const fragment=/* glsl */ `
  uniform sampler2D avenues;
  uniform vec3 haze;
  uniform float light, visibility;
  varying vec2 coord;
  void main(){
    vec4 city=texture2D(avenues,coord);
    float mist=smoothstep(.47,.73,coord.y);
    float glow=texture2D(avenues,coord,3.).r;
    vec3 color=haze*(.72+.28*mist-city.a);
    color+=light*(city.rgb*.45*(1.-mist*.78)+vec3(1.,.48,.24)*glow*.23);
    gl_FragColor=vec4(mix(haze,color,visibility),1.-smoothstep(.66,.87,coord.y));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function CityHorizon() {
  const weather=useDrivingEnvironment();
  const uniforms=useMemo(()=>({
    haze:{value:new THREE.Color()}, light:{value:0}, visibility:{value:1}, avenues:{value:avenues()},
  }),[]);
  useLayoutEffect(()=>{
    const sky=getLighting(weather,"roof");
    uniforms.haze.value.set(sky.haze);
    uniforms.light.value=sky.windows;
    uniforms.visibility.value=weather.rain ? .06 : 1;
  },[uniforms,weather]);
  useEffect(()=>()=>uniforms.avenues.value.dispose(),[uniforms]);
  return <mesh position-y={-6} layers-mask={1<<SCENERY_LAYER} renderOrder={-50}>
    <cylinderGeometry args={[155,155,42,96,1,true]} />
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      side={THREE.BackSide} transparent depthWrite={false} />
  </mesh>;
}
