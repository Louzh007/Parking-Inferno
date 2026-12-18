import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { expandParkingLayoutToSpots, type GameLevel } from "../../../config/gameLevels";
import { pillars, strayCart } from "../../../config/northernLots";
import { getParkingAsphaltMaterial, updateParkingRain } from "../parkingAsphalt";
import { SCENERY_LAYER } from "../sceneLayers";
import MallWall from "./MallWall";
import { shoppingCart } from "./shoppingCart";

const white=0xecebe6, gold=0xe5a624, black=0x262828, metal=0x848680;
function stencil(){
  const canvas=document.createElement("canvas");
  canvas.width=256; canvas.height=512;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle="#e5a624";ctx.fillRect(0,0,256,512);
  ctx.textAlign="center";ctx.fillStyle="white";
  ctx.font="bold 128px Arial";ctx.fillText("B2",128,154);
  ctx.font="bold 69px Arial";ctx.fillText("A 区",128,266);
  ctx.font="bold 113px Arial";ctx.fillText("➜",128,385);
  ctx.fillStyle="#187651";ctx.fillRect(34,416,188,70);
  ctx.font="bold 40px Arial";ctx.fillStyle="white";ctx.fillText("出口 →",128,467);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

// One indexed batch per visibility group, including the emissive fixture faces.
function batch(){
  const positions:number[]=[],rgb:number[]=[],normals:number[]=[],indices:number[]=[],lit:number[]=[],uv:number[]=[];
  const unit=new THREE.BoxGeometry(),color=new THREE.Color(),v=new THREE.Vector3();
  function box(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,yaw=0,emission=0,roll=0){
    const start=positions.length/3;
    color.setHex(tint);
    const rotation=new THREE.Euler(0,yaw,roll,"YXZ");
    for(let i=0;i<24;i++){
      v.fromBufferAttribute(unit.attributes.position,i);
      v.set(v.x*w,v.y*h,v.z*d).applyEuler(rotation);
      positions.push(v.x+x,v.y+y,v.z+z);
      v.fromBufferAttribute(unit.attributes.normal,i).applyEuler(rotation);
      normals.push(v.x,v.y,v.z);
      rgb.push(color.r,color.g,color.b);
      lit.push(emission);
      uv.push(unit.attributes.uv.getX(i),unit.attributes.uv.getY(i));
    }
    for(const i of unit.index!.array)indices.push(start+i);
  }
  function finish(){
    unit.dispose();
    const geometry=new THREE.BufferGeometry();
    for(const [name,array,size] of [["position",positions,3],["normal",normals,3],["color",rgb,3],["lit",lit,1],["uv",uv,2]] as const)
      geometry.setAttribute(name,new THREE.Float32BufferAttribute(array,size));
    geometry.setIndex(indices);
    return geometry;
  }
  return {box,finish};
}

function structure(level:GameLevel){
  const deck=batch(), upper=batch(), columns=batch(), signs=batch();
  const {box}=deck, high=upper.box;
  shoppingCart((t,x,y,z,w,h,d)=>box(x,y,z,w,h,d,t),strayCart.x,strayCart.z);
  for(const [x,z] of pillars){
    const post=columns.box;
    post(x,2.84,z,.525,5.6,.525,white);
    post(x,.46,z,.537,.81,.537,gold);
    post(x,.09,z,.56,.18,.56,black);
    signs.box(x,1.45,z,.531,1.07,.531,white);
    for(const sign of [-1,1])for(const side of [-1,1]){
      const u=x+sign*.216,w=z+side*.216;
      post(u,.492,w,.115,.65,.115,black);
      for(let k=0;k<4;k++){
        post(u,.247+k*.152,w+side*.06,.109,.054,.01,gold,0,0,sign*.6);
        post(u+sign*.06,.247+k*.152,w,.109,.054,.01,gold,Math.PI*.5,0,-side*.6);
      }
    }
  }
  const bays=expandParkingLayoutToSpots(level);
  for(const spot of bays){
    const [x,,z]=spot.position, yaw=spot.rotation[1],c=Math.cos(yaw),s=Math.sin(yaw);
    const w=spot.spotWidth??level.spotWidth,d=spot.spotDepth!;
    box(x,-.015,z,w-.024,.029,d,0x248664,yaw);
    for(const dir of [-1,1]){
      box(x+c*dir*(w/2-.047)+s*(d/2-.075),.002,z-s*dir*(w/2-.047)+c*(d/2-.075),.11,.004,.14,white,yaw);
    }
    const target=level.targetSpots.includes(spot.id);
    const end=d/2-.13;
    box(x-s*end,.039,z-c*end,1.14,.078,.132,black,yaw);
    for(const t of [-.45,0,.45])box(x-s*end+t*c,.052,z-c*end-t*s,.19,.06,.135,gold,yaw);
    high(x,2.65,z,.16,.066,.14,black);
    high(x,2.6,z,.105,.045,.091,target?0x16ff67:0xff2a12,0,3.3);
  }
  // Align the arrow with the gap between the two rows.
  function arrow(x:number,z:number,yaw:number) {
    const dx=Math.sin(yaw), dz=Math.cos(yaw);
    box(x,.003,z,.135,.004,1.25,white,yaw);
    for(const side of [-1,1]){
      box(x+dx*.47+dz*side*.17,.003,z+dz*.47-dx*side*.17,
        .114,.004,.56,white,yaw-side*.74);
    }
  }
  arrow(-2.21,6.92,-Math.PI/2);
  const a = bays.find(bay => bay.id === "A-1")!;
  const b = bays.find(bay => bay.id === "B-6")!;
  const aisleZ = (a.position[2] + a.spotDepth!/2 + b.position[2] - b.spotDepth!/2) / 2;
  arrow(-2.33,aisleZ,Math.PI/2);
  for(const bay of bays){
    if (bay.id==="A-1"||bay.id==="B-1") high(0,2.71,bay.position[2],16,.06,.06,metal);
  }
  for(const x of [-9.6,9.6])high(x,2.71,0,.06,.06,14,metal);
  for(const s of [-1,1]){
    // 减速带放在上下两排立柱的位置，沿车道横向布置。
    for(const z of [-4.4,3.66]){
      for(let i=0;i<7;i++){
        box(6.35*s+(i-3)*.3,.025,z,.3,.05,.235,i%2?gold:black);
      }
    }
    for(let i=-3;i<=3;i++)box(i*1.63,.002,5.72*s,.72,.003,.046,gold);
    // Painted safety zones around posts, clear of the A and B bay markings.
    for(const z of [-4.4,3.66]){
      for(let i=-2;i<=2;i++)box(5*s,.003,z+i*.275,.92,.003,.063,gold,-.42);
      for(const x of [-.44,.44])box(5*s+x,.003,z,.041,.003,1.55,gold);
    }
    arrow(s*6.64,3.56,s<0?Math.PI:0);
  }
  for(let i=-2;i<=2;i++){
    const z=i*4.9;
    high(0,4.34,z,23,.43,.38,0xa9a8a3);
    high(0,3.89,z+.47,23,.082,.082,0x91251b);
    high(0,3.84,z+.65,23,.042,.042,metal);
    high(0,3.69,z-.63,23,.33,.51,0x73787a);
    for(let j=-11;j<=11;j++){
      high(j,3.69,z-.63,.03,.356,.53,0x52565a);
      high(j,3.89,z+.47,.09,.098,.098,0x542221);
    }
    for(let x=-9;x<=9;x+=4.5){
      high(x,3.31,z+.07,1.86,.09,.25,metal);
      high(x,3.25,z+.07,1.77,.074,.252,0xffffef,0,6.4);
      for(const dx of [-.74,.74])high(x+dx,3.74,z+.07,.013,.83,.013,black);
    }
  }
  for(let i=-2;i<=2;i++){
    high(i*4.7,3.98,0,.063,.067,23,0xb32e21);
    high(i*4.7+.17,3.97,0,.046,.05,23,0xb32e21);
    for(const s of [-1,1])high(i*4.7+s*.31,3.4,0,.036,.13,23,metal);
  }
  return {deck:deck.finish(),upper:upper.finish(),columns:columns.finish(),signs:signs.finish()};
}

// The overhead view cuts away nearby structure. Keep the same footprint and
// low striped base in sight so a hidden column never looks like a free bay.
function cutaway(columns:boolean){
  const mat=new THREE.MeshLambertMaterial({vertexColors:columns});
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
      float y=cameraPosition.y-dot(vViewPosition,viewMatrix[1].xyz);
      if(cameraPosition.y>1.24 && y>.39 && vViewPosition.z < 8.35 &&
        abs(vViewPosition.x) < 1.55) discard;
      outgoingLight*=.69+.31*smoothstep(.0,1.35,y);
      #include <opaque_fragment>
    `);
  };
  return mat;
}
function litMaterial(overhead=false){
  const mat=new THREE.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader="attribute float lit; varying float glow; varying vec3 garagePos;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n glow=lit; garagePos=position;");
    shader.fragmentShader="varying float glow; varying vec3 garagePos;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      ${overhead?"if(cameraPosition.y>1.2 && vViewPosition.z<11.25) discard;":""}
      if(garagePos.y < .005 && vColor.g>vColor.r*1.2){
        vec3 eye=normalize(cameraPosition-garagePos);
        vec2 uv=garagePos.xz-eye.xz*3.25/max(.16,eye.y);
        vec2 delta=(fract(uv/vec2(4.5,4.9)+.5)-.5)*vec2(1.9,4.2);
        float glint=fract(sin(dot(garagePos.xz,vec2(12.99,78.23)))*43758.5);
        outgoingLight=outgoingLight*.76+vec3(.27,.28,.26)*exp(-dot(delta,delta)*5.)*(.52+.48*glint);
      }
      outgoingLight += vColor.rgb*glow;
      #include <opaque_fragment>
    `);
  };
  mat.customProgramCacheKey=()=>overhead?"garage-overhead":"garage-bays";
  return mat;
}

function epoxy(){
  const base=getParkingAsphaltMaterial();
  const mat=base.clone();
  mat.roughness=.36;
  mat.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 p=vParkingWorldXZ;
      float lightPool=length(fract(p/vec2(4.5,4.9)+.5)-.5);
      float seam=min(abs(fract(p.x/4.5+.5)-.5),abs(fract(p.y/4.9+.5)-.5));
      float edge=smoothstep(9.,11.55,max(abs(p.x),abs(p.y)));
      diffuseColor.rgb=vec3(.4,.40,.38)*(.98+parkingShoreNoise*.14-.49*lightPool-.29*edge-.07*(1.-smoothstep(0.,.003,seam)));
    `).replace("#include <metalnessmap_fragment>",`
      #include <metalnessmap_fragment>
      roughnessFactor=.27+.13*parkingShoreNoise;
    `).replace("#include <opaque_fragment>",`
      vec3 eye=normalize(cameraPosition-vec3(p.x,0.,p.y));
      vec2 refl=p-eye.xz*3.25/max(.16,eye.y);
      vec2 l=(fract(refl/vec2(4.5,4.9)+.5)-.5)*vec2(2.1,4.5);
      outgoingLight+=vec3(.64,.64,.60)*exp(-dot(l,l)*5.)*(.45+.85*parkingShoreNoise);
      vec2 trolley=(p-vec2(${strayCart.x},${strayCart.z}))*vec2(4.2,3.15);
      outgoingLight*=1.-.41*exp(-dot(trolley,trolley));
      float perimeter=max(abs(p.x),abs(p.y));
      outgoingLight*=1.-.92*smoothstep(11.3,12.6,perimeter);
      #include <opaque_fragment>
    `);
  };
  mat.customProgramCacheKey=()=>"garage-epoxy";
  return mat;
}

export default function Garage({level}:{level:GameLevel}){
  const lobby=useRef<THREE.Group>(null);
  const data=useMemo(()=>structure(level),[level]);
  const materials=useMemo(()=>{
    const sign=stencil(), labels=cutaway(false);
    labels.map=sign;
    return {sign,labels,bay:litMaterial(),post:cutaway(true),lights:litMaterial(true),floor:epoxy()};
  },[]);
  useEffect(()=>()=>{Object.values(data).forEach(g=>g.dispose());},[data]);
  useEffect(()=>()=>{Object.values(materials).forEach(m=>m.dispose());},[materials]);
  useFrame(({clock,camera})=>{
    updateParkingRain(false,clock.elapsedTime);
    if(lobby.current)lobby.current.visible=camera.position.z> -11.25;
  },-1);
  return <group name="garage-b2">
    <mesh rotation-x={-Math.PI/2} position-y={-.002} material={materials.floor} receiveShadow><planeGeometry args={[44,44]} /></mesh>
    <mesh geometry={data.deck} material={materials.bay} receiveShadow />
    <mesh geometry={data.upper} material={materials.lights} layers-mask={1<<SCENERY_LAYER}/>
    <mesh geometry={data.columns} material={materials.post} castShadow receiveShadow />
    <mesh geometry={data.signs} material={materials.labels}/>
    <group ref={lobby}><MallWall /></group>
    {[Math.PI, Math.PI/2,-Math.PI/2].map(yaw=><group key={yaw} rotation-y={yaw}>
      {[[2.84,5.68,white],[.51,.86,gold],[.05,.1,black]].map(([y,h,c],i)=>
        <mesh key={y} position={[0,y,-11.42+i*.005]} receiveShadow><planeGeometry args={[23,h]}/><meshLambertMaterial color={c}/></mesh>)}
    </group>)}
    <mesh rotation-x={Math.PI/2} position-y={5.65} layers-mask={1<<SCENERY_LAYER}><planeGeometry args={[23,23]}/><meshLambertMaterial color="#696a66" /></mesh>
    <pointLight position={[0,2,-9.84]} color="#ffe2ad" distance={8} intensity={27}/>
    {[-1,1].map(s=><pointLight key={s} position={[s*3.6,3.24,s*3.6]} color="#fffff2" distance={10} intensity={42}/>)}
  </group>;
}
