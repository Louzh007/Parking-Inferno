import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { gateLamps, gateLampPoleHeight } from "../../../config/northernLots";
import { outdoorLampsOn, useDrivingEnvironment } from "../../../config/drivingEnvironment";

const amber=0xffd697, iron=0x414249, wood=0x7c5941, frost=0xe7f3ff;
const lamps=[...gateLamps,[-3,-11.37],[5,-11.37],[-18.4,-10],[-18.4,5]];
function build(){
  const xyz:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],lit:number[]=[];
  const block=new THREE.BoxGeometry(), mound=new THREE.SphereGeometry(1,8,5);
  const pole=new THREE.CylinderGeometry(1,1,1,8);
  const shade=new THREE.CylinderGeometry(.14,1,1,4).rotateY(Math.PI/4);
  const glass=new THREE.CylinderGeometry(1,.7,1,4).rotateY(Math.PI/4);
  const p=new THREE.Vector3(),c=new THREE.Color();
  let seed=104;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  function add(color:number,x:number,y:number,z:number,w:number,h:number,d:number,shape:THREE.BufferGeometry=block,emission=0) {
    c.setHex(color).multiplyScalar(.91+rand()*.16);
    const start=xyz.length/3;
    for(let i=0;i<shape.attributes.position.count;i++) {
      p.fromBufferAttribute(shape.attributes.position,i);
      const px=x+p.x*w,py=y+p.y*h,pz=z+p.z*d;
      xyz.push(px,py,pz);
      p.fromBufferAttribute(shape.attributes.normal,i);
      p.set(p.x/w,p.y/h,p.z/d).normalize();
      normals.push(p.x,p.y,p.z);
      const shade=py<.04?.55:1;
      colors.push(c.r*shade,c.g*shade,c.b*shade);
      lit.push(emission);
    }
    for(const i of shape.index!.array) indices.push(start+i);
  }
  function fence(x:number,z:number,alongZ:boolean,length:number,count:number,lights:boolean){
    const step=length/count;
    for(let i=0;i<=count;i++){
      const u=x+(alongZ?0:step*i),v=z+(alongZ?step*i:0);
      add(wood,u,.349,v,.115,.698,.115);
      add(frost,u,.702,v,.093,.044,.095,mound);
      add(frost,u,.012,v,.232,.106,.25,mound);
      if(i===count) continue;
      const a=u+(alongZ?0:step*.5),b=v+(alongZ?step*.5:0);
      for(const y of [.23,.511]){
        add(wood,a,y,b,alongZ?.072:step,.103,alongZ?step:.072);
        add(frost,a,y+.064,b,alongZ?.081:step,.034,alongZ?step:.081);
      }
      if(lights) for(let j=1;j<7;j++){
        const t=j/7;
        add(amber,u+t*step,.517-.17*Math.sin(Math.PI*t),v-(z>0?.06:-.06),.034,.054,.036,block,5+rand()*4);
      }
    }
  }
  for(const s of [-1,1]){
    fence(-11.4,s*11.4,false,22.8,12,true);
    fence(s*11.4,-9.5,true,19,10,false);
    for(const z of [-10.45,10.45]) for(const y of [.23,.511]){
      add(wood,11.4*s,y,z,.072,.103,1.9);
      add(frost,11.4*s,y+.064,z,.081,.034,1.9);
    }
    for(let i=0;i<50;i++){
      const z=-32+1.31*i;
      add(frost,-15.6+s*(2.64+rand()*.23),-.04,z,.52+.25*rand(),.22+rand()*.34,1.04+rand()*.53,mound);
    }
  }
  // Four lightly uneven wheel paths are baked directly into a strip of compacted snow.
  const start=xyz.length/3;
  for(let j=0;j<=128;j++)for(let i=0;i<=48;i++){
    const x=5*i/48-2.5,z=.5*j-32;
    xyz.push(-15.6+x,.025,z);
    normals.push(0,1,0);
    const lane=Math.abs(Math.abs(Math.abs(x+.05*Math.sin(z*.72))-1.07)-.458);
    const tire=1-THREE.MathUtils.smoothstep(lane,.065,.22);
    const bank=THREE.MathUtils.smoothstep(Math.abs(x),1.69,2.5);
    const v=(.45-.33*tire+.4*bank)*(.72+rand()*.44);
    colors.push(v*.9,v*.95,v);
    lit.push(0);
    if(i&&j) {
      const k=start+i+49*j;
      indices.push(k-50,k-1,k,k-50,k,k-49);
    }
  }
  for(let i=-31;i<32;i+=2.56) add(0xc6b088,-15.6,.031,i,.053,.009,.88);
  for(const [x,z] of lamps){
    const road=x<-15,h=road?3.87:gateLampPoleHeight;
    add(iron,x,h*.5,z,.042,h,.042,pole);
    add(iron,x,.148,z,.115,.296,.115,pole);
    add(iron,x,.043,z,.278,.086,.278);
    if(road){
      add(iron,x+.42,h,z,.92,.058,.061);
      add(iron,x+.85,h,z,.384,.11,.185);
      add(amber,x+.85,h-.072,z,.293,.036,.164,block,6);
    }else{
      add(iron,x,h,z,.253,.092,.253);
      add(amber,x,h+.196,z,.207,.31,.207,glass,5.3);
      for(const a of [-1,1])for(const b of [-1,1]) add(iron,x+a*.135,h+.2,z+b*.135,.024,.33,.024);
      add(iron,x,h+.432,z,.283,.162,.283,shade);
      add(frost,x,h+.457,z,.236,.146,.236,shade);
      add(iron,x,h+.538,z,.039,.092,.039,pole);
    }
  }
  for(const a of [pole,mound,block,glass,shade]) a.dispose();
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(indices);
  for(const [name,data] of Object.entries({position:xyz,normal:normals,color:colors,bulb:lit}))
    geometry.setAttribute(name,new THREE.Float32BufferAttribute(data,name==="bulb"?1:3));
  const power=new THREE.Uniform(1);
  const mat=new THREE.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile=s=>{
    s.uniforms.railPower=power;
    s.vertexShader="attribute float bulb; varying float fire;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nfire=bulb;");
    s.fragmentShader="uniform float railPower; varying float fire;\n"+s.fragmentShader.replace("#include <opaque_fragment>",`
      float warmSpill=0.;
      if(vViewPosition.z>0.) {
        vec3 pos=cameraPosition-vec3(vec4(vViewPosition,0.)*viewMatrix);
        float r=length(vec2(pos.x+16.6,min(abs(pos.z-5.),abs(pos.z+10.))));
        warmSpill=(1.-smoothstep(.12,3.04,r))*1.34;
      }
      outgoingLight+=railPower*(fire+warmSpill)*vColor.rgb*vec3(1.,.79,.52);
      #include <opaque_fragment>
    `);
  };
  const data=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++) {
    const r=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
    data.set([255,255,255,Math.round(255*Math.max(0,1-r)**3.5)],4*i);
  }
  const halo=new THREE.DataTexture(data,64,64);
  halo.magFilter=THREE.LinearFilter;
  halo.needsUpdate=true;
  return {geometry,mat,power,halo};
}

export default function Rails(){
  const {geometry,mat,power,halo}=useMemo(build,[]);
  const weather=useDrivingEnvironment();
  const {period}=weather;
  const level={day:.05,dawn:.43,dusk:.78,night:1}[period];
  useEffect(()=>{power.value=level;},[power,level]);
  useEffect(()=>()=>{geometry.dispose();mat.dispose();halo.dispose();},[geometry,mat,halo]);
  return <group>
    <mesh geometry={geometry} material={mat} castShadow receiveShadow />
    {outdoorLampsOn(weather) && lamps.map(([x,z],i)=><sprite key={i} position={x<-15?[x+.85,3.79,z]:[x,2.31,z]} scale={[1.69,1.69,1]}>
      <spriteMaterial map={halo} color="#ffd6a5" blending={THREE.AdditiveBlending} opacity={level*.76} transparent depthWrite={false} />
    </sprite>)}
  </group>;
}
