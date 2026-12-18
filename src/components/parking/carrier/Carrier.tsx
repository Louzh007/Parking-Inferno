import { useFrame } from "@react-three/fiber";
import type { DeckFlight } from "../../../config/drivingChallenges";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { outdoorLampsOn, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { railPath, railWidth, runwayHalfWidth, towers, perimeter } from "../../../config/carrierLayout";
import Aircraft from "./Aircraft";
import JetWake from "./JetWake";
import Deck from "./Deck";
import Ocean from "./Ocean";
import Island from "./Island";
import Service from "./Service";

const steel=0x666c73, rail=0x96999d, shadow=0x353b43, gold=0xe8ac39;
const height=5.05;
const lampPositions = [-1,1].flatMap(side => Array.from({length:31}, (_,i) =>
  [side*(runwayHalfWidth-.14), -40 + 2*i] as const));
function fittings(){
  const cube=new THREE.BoxGeometry(), p=new THREE.Vector3(), n=new THREE.Vector3();
  const tint=new THREE.Color(), q=new THREE.Quaternion();
  const points:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[];
  const lamps:number[]=[], glow:number[]=[], litIndices:number[]=[];
  function box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,yaw=0,pitch=0,lit=false) {
    const xyz=lit ? lamps : points, rgb=lit ? glow : colors, index=lit ? litIndices : indices;
    const start=xyz.length/3;
    q.setFromEuler(new THREE.Euler(pitch,yaw,0,"YXZ"));
    tint.setHex(c);
    for(let i=0;i<cube.attributes.position.count;i++){
      p.fromBufferAttribute(cube.attributes.position,i);
      p.set(p.x*w,p.y*h,p.z*d).applyQuaternion(q);
      xyz.push(x+p.x,y+p.y,z+p.z);
      rgb.push(tint.r,tint.g,tint.b);
      if(!lit){
        n.fromBufferAttribute(cube.attributes.normal,i).applyQuaternion(q);
        normals.push(n.x,n.y,n.z);
      }
    }
    for(const i of cube.index!.array) index.push(start+i);
  }
  // Recessed service decks, steel fascia, kick rails and stanchions.
  box(-.35,-4.05,-10,12.75,7.4,129,shadow);
  for(let i=0;i<perimeter.length;i++){
    const [x,z]=perimeter[i], [X,Z]=perimeter[(i+1)%perimeter.length];
    const len=Math.hypot(X-x,Z-z), yaw=Math.atan2(X-x,Z-z);
    const a=(X-x)/len,b=(Z-z)/len;
    const beam=(offset:number,y:number,w:number,h:number,color:number)=>
      box((x+X)/2+b*offset,y,(z+Z)/2-a*offset,w,h,len,color,yaw);
    beam(0,-.26,.16,.51,steel);
    beam(.38,-.58,1.13,.09,shadow);
    beam(.94,-.12,.036,.036,rail);
    beam(.94,-.32,.021,.021,steel);
    beam(-.046,.012,.08,.025,rail);
    for(let t=.27;t<len;t+=1.1){
      const u=x+t*a, v=z+t*b;
      box(u+.94*b,-.36,v-.94*a,.04,.5,.04,rail,yaw);
      box(u+.42*b,-.65,v-.42*a,1.11,.13,.07,steel,yaw);
    }
  }
  // One shared post at each bend, with the rails meeting inside it.
  // Cap height including the marker is .35 scene units (70 cm).
  railPath.forEach(([x,z],index) => {
    const [X,Z]=railPath[(index+1)%railPath.length];
    const vertical=x===X;
    const length=Math.hypot(X-x,Z-z);
    const dx=(X-x)/length,dz=(Z-z)/length;
    function beam(at:number,y:number,len:number,h:number,w:number,color:number,lit=false) {
      box(x+dx*at,y,z+dz*at,vertical?w:len,h,vertical?len:w,color,0,0,lit);
    }
    beam(length/2,.036,length-railWidth,.072,railWidth,shadow);
    beam(0,.036,railWidth,.072,railWidth,shadow);
    if (!vertical && Math.abs(z)>48) return;
    const count=Math.ceil(length/1.5), span=length/count;
    for(let i=0;i<count;i++) {
      const at=i*span, u=at+span/2;
      const far=z+dz*u < -42 || z+dz*u > 26;
      beam(u,.132,span,.048,.078,steel);
      beam(u,.244,span,.112,.115,0x222935);
      beam(u,.31,span,.022,.133,0xffbd38);
      if (!far) {
        const strips=Math.max(1,Math.round(span/.34));
        for (let j=0;j<strips;j++) {
          const start=points.length;
          beam(at+span*(j+.5)/strips,.244,span/strips*.5,.116,.121,0xffb31c);
          for (let k=start;k<points.length;k+=3) points[k+(vertical?2:0)]+=(points[k+1]-.244)*.85;
        }
      }
      beam(at,.18,.116,.28,.144,steel);
      beam(at,.087,.164,.062,.186,shadow);
      beam(at,.319,.15,.036,.164,shadow);
      beam(at,.343,.095,.014,.108,0xff6b19,true);
    }
  });
  // A single painted turn onto the shared runway. Keep its centreline clear.
  for(let i=0;i<7;i++) {
    const a=(i+.5)*Math.PI/14;
    box(2.62-2.62*Math.sin(a),.005,15.38+2.62*Math.cos(a),.33,.008,.085,gold,-a);
  }
  for(const z of [14,4,-6,-16,-26,-36]){
    for(const sign of [-1,1]) box(sign*.285,.006,z,.124,.01,.82,gold,sign*.73);
  }
  // Flush deck lamps are safe to drive over.
  for(const [x,z] of lampPositions) box(x,.009,z,.23,.018,.35,shadow);
  for(const [x,z] of towers){
    box(x,.077,z,.62,.154,.62,shadow);
    const yaw=x>0?-.67:.72;
    box(x,height-.35,z,.86,.055,.55,shadow);
    for(const s of [-1,1]) {
      for(const t of [-1,1]) box(x+s*.164,height/2,z+t*.164,.045,height,.045,steel);
      for(let i=0;i<9;i++){
        box(x+s*.164,.27+i*.54,z,.027,.028,.62,rail,0,i%2?1.04:-1.04);
        box(x,.27+i*.54,z+s*.164,.027,.028,.62,rail,Math.PI/2,i%2?1.04:-1.04);
      }
      for(let k=-1;k<=1;k++){
        const dx=k*.285;
        const u=x+Math.cos(yaw)*dx,v=z-Math.sin(yaw)*dx;
        box(u,height+s*.15,v,.258,.236,.18,shadow,yaw,.34);
        box(u+.092*Math.sin(yaw),height+s*.15-.034,v+.092*Math.cos(yaw),.222,.201,.016,0xffe3b5,yaw,.34,true);
      }
    }
  }
  cube.dispose();
  const metal=new THREE.BufferGeometry(), glass=new THREE.BufferGeometry();
  metal.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  metal.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  metal.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  metal.setIndex(indices);
  glass.setAttribute("position",new THREE.Float32BufferAttribute(lamps,3));
  glass.setAttribute("color",new THREE.Float32BufferAttribute(glow,3));
  glass.setIndex(litIndices);
  const data=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++){
    const r=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
    data.set([255,255,255,Math.round(255*Math.max(0,1-r)**3)],i*4);
  }
  const halo=new THREE.DataTexture(data,64,64);
  halo.magFilter=THREE.LinearFilter;
  halo.needsUpdate=true;
  return {metal,glass,halo};
}

function RunwayLights({clock,flight}: {
  clock:React.RefObject<number>; flight:React.RefObject<DeckFlight>;
}) {
  const lamps = useMemo(()=>{
    const geometry=new THREE.BoxGeometry(.139,.035,.248);
    const material=new THREE.MeshBasicMaterial({toneMapped:false});
    const batch=new THREE.InstancedMesh(geometry, material, lampPositions.length);
    const transform=new THREE.Matrix4();
    lampPositions.forEach(([x,z],i)=>batch.setMatrixAt(i,transform.makeTranslation(x,.031,z)));
    return batch;
  },[]);
  useEffect(()=>()=>{lamps.dispose(); lamps.geometry.dispose(); lamps.material.dispose();},[lamps]);
  useFrame(()=>{
    const {closed} = flight.current;
    if(closed) {
      const flash = .18+.82*Math.pow(.5+.5*Math.cos(clock.current*12),2);
      lamps.material.color.setRGB(4.8*flash,.04*flash,.012*flash);
    } else lamps.material.color.setRGB(.018,2.55,.39);
  });
  return <primitive object={lamps} />;
}

export default function Carrier({clock,flight,carRef}: {
  carRef: React.RefObject<THREE.Group | null>;
  clock:React.RefObject<number>; flight:React.RefObject<DeckFlight>;
}){
  const weather=useDrivingEnvironment();
  const {period}=weather;
  const gain={dusk:1,day:.04,night:1.12,dawn:.5}[period];
  const {metal,glass,halo}=useMemo(fittings,[]);
  useEffect(()=>()=>{metal.dispose();glass.dispose();halo.dispose();},[metal,glass,halo]);
  return <group name="open-sea">
    <Ocean timer={clock} />
    <Deck />
    <RunwayLights clock={clock} flight={flight} />
    <group position={[-15,0,-10]} scale={1.52}><Island /></group>
    <Aircraft flight={flight} />
    <JetWake flight={flight} carRef={carRef} />
    <Service />
    <mesh geometry={metal} receiveShadow castShadow><meshLambertMaterial vertexColors /></mesh>
    <mesh geometry={glass}><meshBasicMaterial vertexColors toneMapped={false} color={[gain*4.5,gain*4.5,gain*4.5]} /></mesh>
    {outdoorLampsOn(weather) && <>
      {towers.map(([x,z])=><sprite key={z} position={[x,height,z]} scale={[3.2,3.2,1]}>
        <spriteMaterial map={halo} opacity={gain*.63} color="#ffdcad" blending={THREE.AdditiveBlending} transparent depthWrite={false} />
      </sprite>)}
      <pointLight position={[6.4,4.55,6.1]} distance={13} color="#ffdaa2" intensity={gain*142} />
      <pointLight position={[-6.3,4.25,-2.6]} distance={14} color="#ffda9a" intensity={gain*143} />
      <pointLight position={[6.4,4,-14]} distance={15} color="#ffd69b" intensity={gain*106} />
      <pointLight position={[-6.3,4.1,-30]} distance={14} color="#ffe1af" intensity={gain*133} />
    </>}
  </group>;
}
