import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { freight } from "../../../config/carrierLayout";

const tire=0x181c22, steel=0x565962, yellow=0xe2a131, white=0xd7d6c8;
const olive=0x757356, oak=0x9e774e;

function equipment() {
  const cube=new THREE.BoxGeometry();
  const drum=new THREE.CylinderGeometry(1,1,1,12).rotateZ(Math.PI/2);
  const p=new THREE.Vector3(), tint=new THREE.Color();
  const xyz:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[];
  const shadowPoints:number[]=[], opacity:number[]=[], shadowIndex:number[]=[];
  let seed=457;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;

  // Bake penumbrae in one vertex-alpha mesh, including wheel contact.
  function shade(x:number,z:number,w:number,d:number,blur:number,alpha:number) {
    const first=shadowPoints.length/3;
    for(const v of [-1,0,1]) {
      const a=blur*v+w/2,b=blur*v+d/2;
      for(const [u,t] of [[-1,-1],[-1,1],[1,1],[1,-1]]) {
        shadowPoints.push(x+u*a,.013,z+t*b);
        opacity.push(.004,.005,.008,alpha*(1-v)*.5);
      }
    }
    shadowIndex.push(first,first+1,first+2,first,first+2,first+3);
    for(let j=0;j<8;j++) {
      const a=first+j,b=a+(j%4===3?-3:1);
      shadowIndex.push(a,b,b+4,a,b+4,a+4);
    }
  }
  function box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,shape:THREE.BufferGeometry=cube) {
    const first=xyz.length/3;
    tint.setHex(c).multiplyScalar(.87+random()*.18);
    for(let i=0;i<shape.attributes.position.count;i++) {
      p.fromBufferAttribute(shape.attributes.position,i);
      const ao=(.88+p.y*.17)*(.69+.31*Math.min(1,(y+p.y*h)*2.1));
      xyz.push(x+w*p.x,y+h*p.y,z+d*p.z);
      colors.push(ao*tint.r,ao*tint.g,ao*tint.b);
    }
    normals.push(...shape.attributes.normal.array);
    for(const k of shape.index!.array) indices.push(k+first);
  }
  function wheels(x:number,z:number,w:number,d:number) {
    const r=.117;
    shade(x,z,w,d,.29,.67);
    for(const sign of [-1,1]) {
      const pz=z+sign*d*.307;
      box(steel,x,r,pz,w*.85,r*.45,r*.45);
      for(const side of [-1,1]) {
        const px=x+side*(w*.5-r*.43);
        box(tire,px,r,pz,r*.84,r,r,drum);
        box(steel,px+side*r*.4,r,pz,r*.063,r*.65,r*.65,drum);
        box(white,px+side*r*.44,r,pz,r*.077,r*.47,r*.47,drum);
        box(steel,px+side*r*.48,r,pz,r*.081,r*.19,r*.19,drum);
        shade(px,pz,r*1.12,r*1.36,r*.47,.76);
      }
    }
  }
  function cart(x:number,z:number,w:number,d:number,c:number) {
    wheels(x,z,w,d);
    box(steel,x,.238,z,w,.076,d);
    box(0xaaa698,x,.287,z,w+.014,.034,d);
    const h=c===olive?.41:.51;
    for(const i of [-1,1]) {
      const pz=z+d*i*.235;
      box(c,x,.304+h*.5,pz,w*.875,h,d*.45);
      box(tire,x,.304+h*.85,pz,w*.89,.015,d*.456);
      for(const s of [-1,1]) {
        box(0x56534b,x+w*.425*s,.304+h*.5,pz,.033,h+.015,d*.457);
        box(0xc7b895,x+w*.446*s,.304+h*.63,pz,.013,.073,d*.139);
        box(c,x,.306+h*.5,pz+d*.206*s,w*.917,h+.01,.043);
        box(0xd5a757,x+w*.273*s,.317+h,pz,.034,.024,d*.458);
        box(yellow,x+w*.479*s,.38,z+d*i*.47,.043,.32,.041);
      }
      box(steel,x,.392,z+d*i*.471,w,.035,.035);
      box(0xcab592,x,.52,z+d*i*.477,w*.34,.061,.013);
      box(0xd6a854,x+w*.273*i,.297+h*.5,z,w*.041,h+.023,.935*d);
    }
    box(steel,x,.276,z,.034,.05,d*1.04);
  }

  for(const [left,right,back,front] of freight) {
    const x=(left+right)*.5,z=(back+front)*.5;
    const width=right-left,depth=front-back;
    for(const s of [-1,1]) cart(x+width*.25*s,z,width*.433,depth*.91,s===1?olive:oak);
  }
  cube.dispose();
  drum.dispose();
  const mesh=new THREE.BufferGeometry(), shadows=new THREE.BufferGeometry();
  mesh.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  mesh.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  mesh.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);
  shadows.setAttribute("position",new THREE.Float32BufferAttribute(shadowPoints,3));
  shadows.setAttribute("color",new THREE.Float32BufferAttribute(opacity,4));
  shadows.setIndex(shadowIndex);
  return {mesh,shadows};
}

export default function Service() {
  const {mesh,shadows}=useMemo(equipment,[]);
  useEffect(()=>()=>{mesh.dispose(); shadows.dispose();},[mesh,shadows]);
  return <group name="deck-cargo">
    <mesh geometry={mesh} castShadow receiveShadow><meshLambertMaterial vertexColors /></mesh>
    <mesh geometry={shadows} renderOrder={1}>
      <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass />
    </mesh>
  </group>;
}
