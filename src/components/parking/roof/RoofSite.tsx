import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { outdoorLampsOn, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { siteStripZ, hoistLanes, hoistLaneWidth, type Hoists } from "../../../config/roofLayout";
import { barrierMaterials } from "../concreteMaterials";
import { getParkingPaintMaterial } from "../parkingAsphalt";
import { SCENERY_LAYER } from "../sceneLayers";
import TowerCrane from "./TowerCrane";
import SiteProps from "./SiteProps";
import SkyCity from "./SkyCity";
import CityHorizon from "./CityHorizon";

const towers = [
  [-5.7, 4.25, siteStripZ], [3.36, 4.22, siteStripZ], [-.3, 4.9, -11.47],
  [11.47, 4.66, -5.3], [-11.47, 4.6, 7], [7, 4.7, 11.47],
];

function siteGeometry() {
  const stone: THREE.BufferGeometry[] = [], hardware: THREE.BufferGeometry[] = [];
  const paint: THREE.BufferGeometry[] = [], lenses: THREE.BufferGeometry[] = [];
  const iron = 0x555052, wood = 0xb98c5f, yellow = 0xefa826, black = 0x252526;
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,
    bucket=hardware,yaw=0,roll=0) {
    const g = new THREE.BoxGeometry(w,h,d).rotateZ(roll).rotateY(yaw).translate(x,y,z);
    const tint = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count*3);
    for(let i=0; i<colors.length; i+=3) tint.toArray(colors,i);
    g.setAttribute("color", new THREE.BufferAttribute(colors,3));
    bucket.push(g);
    return g;
  }
  function post(x:number,z:number,h:number) {
    box(x,h*.5,z,.235,h,.235,0xb7b2a5,stone);
    for(const dx of [-.071,.071]) for(const dz of [-.071,.071]) {
      box(x+dx,h+.31,z+dz,.016,.66+.075*Math.sin(x*7+dz*25),.016,0x623f2b);
    }
    for (const dy of [.07,.25,.45]) for(const s of [-1,1]) {
      box(x+s*.08,h+dy,z,.009,.011,.17,iron);
      box(x,h+dy,z+s*.08,.17,.011,.009,iron);
    }
  }
  // 沥青已铺满屋顶。顶层边梁只保留侧面和底面，避免与路面在 y=0 争抢深度。
  const slabThickness = .24;
  function perimeterBeam(tier:number, x:number, z:number, w:number, d:number) {
    const y = -slabThickness/2 - tier*2.3;
    const beam = box(x,y,z,w,slabThickness,d,0x918b83,stone);
    if (tier === 0) {
      const normals = beam.getAttribute("normal");
      beam.setIndex(Array.from(beam.index!.array).filter(i => normals.getY(i) < .5));
    }
  }
  for(const s of [-1,1]) {
    for (let tier=0; tier<4; tier++) {
      perimeterBeam(tier,s*11.33,0,.5,23.16);
      perimeterBeam(tier,0,s*11.33,23.16 - 2*.5,.5);
    }
    for (let i=-4; i<=4; i++) {
      const p=i*2.54;
      const shade=i%2?0xaca99e:0x979793;
      box(s*11.48,.16,p,.16,.32,2.53,shade,stone);
      box(p,.16,s*11.48,2.53,.32,.16,shade,stone);
      if(i%2===0) {
        post(p,s*11.48,.77);
        post(s*11.48,p,.77);
        const columnY = -(8 + slabThickness)/2;
        box(p,columnY,s*11.12,.38,8-slabThickness,.38,0x817976,stone);
        box(s*11.12,columnY,p,.38,8-slabThickness,.38,0x817976,stone);
      }
    }
    post(s*11.45, s*11.45, 1.2);
    post(s*11.45,-s*11.45, 1.2);
  }
  // Lift shaft surrounded by temporary timber rails, wall caps and exposed rebar.
  const shaft = [stone.length, hardware.length];
  box(.05,-2.5,-1.14,3.1,.15,2,0x101218);
  for(const s of [-1,1]) {
    box(.05+s*1.6,-1.18,-1.14,.13,2.48,2.18,0x716964,stone);
    box(.05,-1.18,-1.14+s*1.05,3.2,2.48,.14,0x696764,stone);
    for(const z of [-2.16,-1.15,-.18]) box(.05+s*1.59,.33,z,.068,.66,.068,wood);
    for(const y of [.32,.62]) box(.05+s*1.59,y,-1.14,.055,.074,2.05,wood);
    post(.05+s*1.59,0,.59);
    post(.05+s*1.59,-2.16,.47);
  }
  for(const x of [-.5,.57]) box(x,.35,-2.17,.065,.7,.065,wood);
  for(const y of [.32,.62]) box(.05,y,-2.17,3.24,.076,.049,wood);
  for(let i=0;i<8;i++) {
    const x=(i-3.5)*1.48;
    box(x,.21,0,1.465,.42,.18,0xbeb9af,stone);
    box(x,.055,0,1.47,.11,.26,0x99938a,stone);
    for(const dx of [-.48,.48]) box(x+dx,.31,0,.028,.03,.19,0x564f49);
    if(i===1 || i===4 || i===7){
      box(x,.217,0,1.444,.376,.194,black);
      for(let j=-3;j<=3;j++) box(x+j*.184,.216,0,.082,.37,.2,yellow,hardware,0,-.5);
    }
  }
  [stone, hardware].forEach((parts,index) => {
    for (let i=shaft[index]; i<parts.length; i++) parts[i].translate(0,0,siteStripZ);
  });
  // Four louvred work lights per mast.
  for(const [x,h,z] of towers) {
    box(x,h*.5,z,.059,h,.059,iron);
    box(x,.24,z,.16,.48,.154,0x625948);
    for(const dx of [-.15,.15]) for(const dy of [-.115,.115]) {
      box(x+dx,h+dy,z,.27,.16,.15,black);
      box(x+dx,h+dy,z,.23,.129,.156,0xffe1a4,lenses);
      box(x+dx,h+dy+.093,z,.29,.025,.25,iron);
    }
  }
  function stripe(x:number,z:number,w:number,d:number,yaw=0) {
    box(x,.002,z,w,.002,d,0xffffff,paint,yaw);
  }
  function hatch(x:number,z:number,w:number,d:number) {
    for (const s of [-1,1]) {
      stripe(x+w*s/2,z,.043,d);
      stripe(x,z+d*s/2,w,.043);
    }
    for(let i=-d/2+.04; i<d/2; i+=.38) {
      const dz=Math.min(.6,d/2-i);
      stripe(x-w/2+w*dz/1.2,z+i+dz/2,Math.hypot(w*dz/.6,dz),.045,-Math.atan2(.6,w));
    }
  }
  for (const x of hoistLanes) hatch(x,0,hoistLaneWidth,7.8);
  for (const z of [5.67,9.43]) for (let i=-3;i<=3;i++) stripe(i*2,z,.89,.048);
  for(const [x,z] of [[-4.57,4.81],[4.6,-4.94],[-7,6.7],[6.1,6.65]]) {
    box(x,.006,z,.85,.012,.61,0x5a4841);
    for (const dx of [-.36,.36]) for(const dz of [-.235,.235]) box(x+dx,.017,z+dz,.026,.016,.026,iron);
  }
  function merge(parts: THREE.BufferGeometry[]) {
    const g=mergeGeometries(parts)!;
    parts.forEach(part=>part.dispose());
    return g;
  }
  return { walls:merge(stone), hardware:merge(hardware), paint:merge(paint), lenses:merge(lenses) };
}

function lampBloom() {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d")!;
  const gradient=ctx.createRadialGradient(64,64,1,64,64,64);
  for(const [t,a] of [[0,1],[.13,.65],[.29,.26],[.55,.075],[1,0]]) {
    gradient.addColorStop(t,`rgba(255,255,255,${a})`);
  }
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

export default function RoofSite({ hoists }: { hoists: React.RefObject<Hoists> }) {
  const far=useRef<THREE.Group>(null);
  const weather=useDrivingEnvironment();
  const {period}=weather;
  const glow={night:1,dusk:.78,dawn:.36,day:.025}[period];
  const geometry=useMemo(siteGeometry,[]);
  const halo=useMemo(lampBloom,[]);
  const paint=useMemo(()=> {
    const original=getParkingPaintMaterial("road-center");
    const copy=original.clone();
    copy.color.set("#ebba5c");
    copy.onBeforeCompile=original.onBeforeCompile;
    copy.customProgramCacheKey=original.customProgramCacheKey;
    return copy;
  },[]);
  useLayoutEffect(()=>{far.current?.traverse(o=>o.layers.set(SCENERY_LAYER));},[]);
  useEffect(()=>()=>{Object.values(geometry).forEach(g=>g.dispose());paint.dispose();halo.dispose();},[geometry,paint,halo]);
  return <group name="roof-site">
    <group ref={far}>
      <SkyCity />
      <CityHorizon />
    </group>
    <TowerCrane hoists={hoists} />
    <SiteProps />
    <mesh geometry={geometry.walls} castShadow receiveShadow>
      <meshLambertMaterial map={barrierMaterials().concrete.map} vertexColors />
    </mesh>
    <mesh geometry={geometry.hardware} castShadow receiveShadow><meshLambertMaterial vertexColors /></mesh>
    <mesh geometry={geometry.paint} material={paint} receiveShadow />
    <mesh geometry={geometry.lenses}>
      <meshBasicMaterial color={[6*glow,4.6*glow,2.65*glow]} toneMapped={false} />
    </mesh>
    {outdoorLampsOn(weather) && <>
      {towers.map(([x,y,z],i)=><sprite key={i} position={[x,y,z]} scale={[2.25,2.25,1]} renderOrder={4}>
        <spriteMaterial map={halo} color="#ffce81" opacity={glow*.66} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </sprite>)}
      <pointLight position={[3.55,3.9,1.3]} color="#ffc576" intensity={glow*99} distance={10} />
      <pointLight position={[-6.25,4.85,1.2]} color="#ffce87" intensity={glow*95} distance={10} />
      <pointLight position={[.4,4,-9.6]} color="#ffc982" intensity={glow*94} distance={10} />
    </>}
  </group>;
}
