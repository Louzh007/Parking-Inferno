import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SCENERY_LAYER } from "../sceneLayers";

const layer = 1 << SCENERY_LAYER;
const { sin, cos, abs, max, min, hypot } = Math;
const ease = THREE.MathUtils.smoothstep;
function sequence(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

// Paint four different fir silhouettes once. Dark drooping twigs underneath each
// branch and broken patches of snow on top survive downsampling to the mirrors.
function pineAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 768;
  const g = canvas.getContext("2d")!;
  const rand = sequence(12871);
  function line(x:number,y:number,u:number,v:number,w:number,c:string) {
    g.beginPath();
    g.moveTo(x,y);
    g.lineTo(u,v);
    g.lineWidth=w;
    g.strokeStyle=c;
    g.stroke();
  }
  g.lineCap="round";
  for(let t=0;t<4;t++){
    const mid=t*384+192, lean=rand()*22-11;
    const trunk = (p:number)=>mid+lean*(1-p)+2*sin(p*19);
    for(let i=1;i<=40;i++){
      line(trunk((i-1)/40),i*19-11,trunk(i/40),i*19+8,.8+i*.34,"#413e41");
    }
    const layers=26+2*t, breadth=127+rand()*28;
    for(let i=layers;i>=0;i--){
      const f=i/layers, y=21+f*(561+21*t)+rand()*12, width=breadth*(.04+Math.pow(f,.77))*(.79+.29*rand());
      for(let j=0;j<6;j++){
        const phi=(j+.29*rand())*1.047+i*.56;
        if(rand()<.12) continue;
        const dx=width*cos(phi)*(.64+rand()*.48);
        const dy=width*(.09+.22*rand()+.16*sin(phi))+9;
        const base=trunk(f)+rand()*4-2;
        const count=Math.ceil(7+width*.15);
        const dark=sin(phi)<.15;
        const bark=dark?"#252e32":"#364847";
        line(base,y,base+dx,y+dy,1+3*f,bark);
        for(let k=0;k<count;k++){
          const p=(k+rand())/count, x=base+dx*p;
          const h=y+dy*(1-(1-p)**1.6)+rand()*5;
          const a=6+f*(7+rand()*19)*(1-.5*p);
          const u=x+(p-.15)*cos(phi)*a*.42+(rand()-.5)*a;
          const v=h+a*(.45+rand()*.65);
          line(x,h,u,v,2+6*f,bark);
          for(let n=0;n<4;n++){
            const d=rand();
            line(x+(u-x)*d,h+(v-h)*d,u+(rand()-.5)*16,v+rand()*8,1+rand()*2,rand()>.45?bark:"#526661");
          }
          if(rand()>(t===1?.42:.12)){
            line(x,h-2,u,v-a*.42,3+11*f, dark?"#687f8e":"#8498ac");
            line(x-1,h-4,u-1,v-a*.58,2+f*(4+rand()*6),dark?"#9aafbb":rand()<.4?"#c1d1df":"#e2e9ef");
          }
        }
      }
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

// Keep the asphalt, lodge foundations and the mountain pass clear. Falloff
// from each footprint produces snow banks without a seam at the lot boundary.
function terrain(x:number,z:number) {
  const radius=hypot(x,z);
  const edge=max(abs(x),abs(z))-11.58;
  const pass=max(abs(x+15.6)-2.68,abs(z)-32.4);
  const cabins=max(abs(x-1.5)-8.6,abs(z+15.5)-3.95);
  const free=min(edge,pass,cabins);
  const ridge=.37*sin(.41*x+.17*z)+.29*cos(.51*z)+.18*sin(x*1.5-z*.7)*cos(z*1.11);
  const banks=(.52+ridge*.41)*(1-ease(free,1.3,4));
  const hill=ease(radius,21,57)*(2.6+sin(x*.21+z*.11)+1.1*cos(.22*z));
  const valley=ease(abs(x-z*.93),6,26);
  return -.044+ease(free,0,1.26)*(banks+.24+.25*ridge+hill*(.32+.68*valley));
}

function snowfield(roots:number[][]){
  const axis:number[]=[];
  for(let a=-62;a<62;a+=abs(a)>27?2:.5) axis.push(a);
  const size=axis.length;
  const positions:number[]=[], indices:number[]=[], colors:number[]=[];
  for(const [i,z] of axis.entries()) for(const [j,x] of axis.entries()){
    const k=positions.length/3;
    positions.push(x,terrain(x,z),z);
    const shade=.92+.055*cos(.82*x+.6*z)+.022*sin(x*8.7-z*3.37);
    colors.push(shade*.89,shade*.94,shade);
    if(i && j && max(abs(x-.25),abs(z-.25))>11.25) indices.push(k-size-1,k-1,k,k-size-1,k,k-size);
  }
  // Bake local occlusion at the snow surface so cutout trunks feel grounded.
  for(const [x,z,h] of roots){
    const r=h*.42;
    const a=axis.findIndex(u=>u>x-r);
    const b=axis.findIndex(u=>u>z-r);
    if(a<0 || b<0) continue;
    for(let i=b;i<size && axis[i]<z+r;i++) for(let j=a;j<size && axis[j]<x+r;j++){
      const t=hypot(x-axis[j],z-axis[i])/r;
      const shadow=.46+.54*ease(t,0,1);
      const k=(i*size+j)*3;
      for(let c=0;c<3;c++) colors[k+c]=max(.19,colors[k+c]*shadow);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function forest(roots:number[][]){
  const rand=sequence(49181), xyz:number[]=[], uv:number[]=[], index:number[]=[], rgb:number[]=[];
  function tree(x:number,z:number,h:number){
    roots.push([x,z,h]);
    const y=terrain(x,z)-.15;
    const r=hypot(x,z);
    const width=h*(.37+rand()*.24);
    const u=Math.floor(rand()*4)/4;
    const tint=.68+rand()*.37;
    const faces=r<25?2:1;
    for(let f=0;f<faces;f++){
      const a=Math.atan2(-x,-z)+(f-.5)*(faces-1)*1.57+.22*(rand()-.5);
      const dx=cos(a)*width/2,dz=-sin(a)*width/2;
      const start=xyz.length/3;
      xyz.push(x-dx,y,z-dz,x+dx,y,z+dz,x+dx,y+h,z+dz,x-dx,y+h,z-dz);
      uv.push(u,0,u+.25,0,u+.25,1,u,1);
      for(const b of [.59,.59,1,1]) rgb.push(b*tint,b*tint,b*tint);
      index.push(start,start+1,start+2,start,start+2,start+3);
    }
  }
  for(let i=0;i<900;i++){
    const a=rand()*Math.PI*2,r=18+rand()*41;
    const x=r*sin(a),z=r*cos(a);
    if(max(abs(x),abs(z))<14 || (abs(x+15.6)<3.8 && abs(z)<35) ||
      (abs(x-1.5)<10 && z<0 && z>-21)) continue;
    const clearing=ease(abs(x-z*.92),4,15);
    if(r<29 && clearing<.62) continue;
    tree(x,z,(2.2+rand()**1.6*5.9)*(.53+.47*clearing));
  }
  for(const [x,z,h] of [[-9,-14,5.5],[-11,-17,4.3],[-18.9,-8,6.5],
    [1.45,-14.9,4.3],[11,-13.6,6.6],[13,-5,7.6],[12.7,3,4.3],[-6,13,5.1],[10,13,6.1]]) tree(x,z,h);
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
  g.setIndex(index);
  return g;
}

// A closed, ridged strip. The cold rock shows through the steepest faces.
function mountains(){
  const rand=sequence(51982);
  const xyz:number[]=[], indices:number[]=[], rgb:number[]=[];
  const steps=512, rows=10;
  for(let i=0;i<steps;i++){
    const a=i/steps*Math.PI*2;
    const valley=ease(abs(sin(a-.76)),.08,.58);
    const peak=5.5+valley*6.2+2.5*sin(a*7)+1.5*sin(a*16)+sin(a*41)+.6*rand();
    for(let j=0;j<rows;j++){
      const q=j/(rows-1),r=44+q*26+2.4*sin(a*31+q)+.91*rand();
      const h=-1.5+peak*q+q*(sin(a*67+q*3)+rand()*.86);
      xyz.push(r*sin(a),h,r*cos(a));
      const tone=.26+q*.49+.22*rand()+.15*sin(a*31.+q*2.);
      rgb.push(.84*tone,.92*tone,tone);
      if(!j) continue;
      const k=xyz.length/3-1, next=((i+1)%steps)*rows+j;
      indices.push(k-1,k,next,next,next-1,k-1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const skyVertex = /* glsl */ `
  varying vec3 ray;
  void main(){
    ray=position;
    vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    gl_Position=p.xyww;
  }`;

const skyFragment = /* glsl */ `
  varying vec3 ray;
  uniform float time, strength;
  float hash(float x){return fract(sin(x)*4317.315);}
  float noise(float p){
    float a=floor(p), f=fract(p);
    return mix(hash(a),hash(a+1.),f*f*(3.-2.*f));
  }
  vec3 ribbon(float angle,float h,float seed) {
    float wave=angle*4.+seed+time*.043;
    float u=angle+.045*sin(wave*2.5)+.029*sin(wave*4.+time*.05);
    float floorY=.106+.037*sin(wave)+.034*sin(wave*2.5+seed)+.019*sin(wave*4.);
    float lift=h-floorY;
    float thickness=.04+.08*noise(u*6.+seed);
    float energy=.12+pow(.5+.5*cos(3.*wave+1.4*sin(wave)),1.3)*.75;
    float axis=angle+seed+.018*sin(wave*3.)+h*.095;
    float streak=.33+.67*noise(axis*67.)+.32*noise(axis*260.+time*.08);
    float body=exp(-max(lift,0.)/thickness)*smoothstep(-.021,.008,lift);
    vec3 tone=mix(vec3(.18,1.,.36),vec3(.39,.15,.82),smoothstep(.0,.19,lift));
    float halo=.11*exp(-abs(lift)*16.);
    return (tone*streak*body+vec3(.19,.85,.65)*halo)*energy;
  }
  void main() {
    vec3 d=normalize(ray);
    float h=d.y;
    if(h<=0.) discard;
    float a=atan(-d.x,-d.z);
    float b=atan(d.x,d.z);
    float fade=smoothstep(-.01,.06,h)*(1.-smoothstep(.35,.68,h));
    vec3 lights=mix(ribbon(b,h,1.3),ribbon(a,h,0.),smoothstep(-.47,.47,-d.z));
    vec2 uv=d.xz*170./(1.+h);
    vec2 cell=floor(uv);
    float state=hash(dot(cell,vec2(84.13,13.6)));
    float stars=smoothstep(.944,1.,state)*(1.-smoothstep(.015,.19,length(fract(uv)-.5)));
    vec3 color=lights*fade*.79+vec3(.69,.86,1.)*stars*smoothstep(.01,.12,h)*.68;
    gl_FragColor=vec4(color*strength,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function Landscape(){
  const { period,rain }=useDrivingEnvironment();
  const {snow,ridge,trees,map,uniforms}=useMemo(()=>{
    const roots:number[][]=[];
    const trees=forest(roots);
    return {snow:snowfield(roots),ridge:mountains(),trees,map:pineAtlas(),
      uniforms:{time:{value:0},strength:{value:1}}};
  },[]);
  useEffect(()=>()=>{snow.dispose();ridge.dispose();trees.dispose();map.dispose();},[snow,ridge,trees,map]);
  useFrame(({clock})=>{
    uniforms.time.value=clock.elapsedTime;
    uniforms.strength.value=rain ? .19 : 1;
  });
  return <group name="polar-valley">
    <mesh geometry={snow} receiveShadow layers-mask={layer}><meshLambertMaterial vertexColors /></mesh>
    <mesh geometry={ridge} layers-mask={layer}><meshLambertMaterial vertexColors side={THREE.DoubleSide} /></mesh>
    <mesh geometry={trees} layers-mask={layer}>
      <meshBasicMaterial vertexColors map={map} side={THREE.DoubleSide} alphaTest={.31}
        color={{night:"#8598b2",day:"#fffdf8",dusk:"#dbb0a1",dawn:"#cabfcb"}[period]} />
    </mesh>
    {period==="night" && <mesh layers-mask={layer} frustumCulled={false} renderOrder={-15}>
      <boxGeometry />
      <shaderMaterial vertexShader={skyVertex} fragmentShader={skyFragment} uniforms={uniforms}
        side={THREE.BackSide} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
    </mesh>}
  </group>;
}
