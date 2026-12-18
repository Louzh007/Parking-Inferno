import { seafront } from "./treeLayout";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";

// Static geometry is packed directly into five batches. Only the luminous
// glass and pavement wash change at dusk, with no extra shadow maps.
function buildPromenade() {
  let seed = 6275;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tau = 2 * Math.PI;
  const iron = 0x393937, brass = 0xbc8c53;
  const tint = new THREE.Color();
  function batch() {
    const xyz: number[] = [], rgb: number[] = [], indices: number[] = [];
    function add(g: THREE.BufferGeometry, x: number, y: number, z: number,
      w: number, h: number, d: number, color: number, intensity = 1) {
      const p = g.attributes.position;
      const offset = xyz.length / 3;
      tint.setHex(color).multiplyScalar(intensity);
      for (let i = 0; i < p.count; i++) {
        xyz.push(x + w * p.getX(i), y + h * p.getY(i), z + d * p.getZ(i));
        rgb.push(tint.r, tint.g, tint.b);
      }
      if (g.index) for (const i of g.index.array) indices.push(offset + i);
      else for (let i = 0; i < p.count; i++) indices.push(offset + i);
    }
    function finish() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(xyz,3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(rgb,3));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }
    return {add,finish};
  }

  const fixtures = batch(), floor = batch(), light = batch();
  const cube = new THREE.BoxGeometry();
  const tube = new THREE.CylinderGeometry(1,1,1,8);
  const slab = new THREE.PlaneGeometry().rotateX(-Math.PI/2);
  const crown = new THREE.CylinderGeometry(.13,1,1,6);
  const glass = new THREE.CylinderGeometry(1,.63,1,6);
  const foliage = new THREE.IcosahedronGeometry(1);
  function box(x:number, y:number, z:number, w:number, h:number, d:number, color:number) {
    fixtures.add(cube,x,y,z,w,h,d,color);
  }
  // Individual granite pavers, darker mortar and a narrow seaside parapet.
  floor.add(cube,1,-.041,-13.125,40,.076,3.15,0x736962);
  for (let i=0;i<80;i++) for (let j=0;j<8;j++) {
    const color = j===2 ? 0xbf9c78 : j===0 || j===7 ? 0x948781 : 0xbcae9f;
    floor.add(slab,-18.75+i*.5,0,-11.55-(j+.5)*.39375,.493,1,.387,color,.85+rand()*.21);
  }
  floor.add(cube,1,-.643,-14.55,40,1.72,.3,0x887e75);
  for (let i=0;i<40;i++) {
    const x = i - 18.5;
    floor.add(cube,x,.238,-14.55,.993,.049,.32,0xbba894,.83+rand()*.21);
    fixtures.add(tube,x,.412,-14.55,.016,.3,.016,iron);
    if (i%5===0) {
      box(x,.308,-14.55,.245,.616,.245,0x8a7e74);
      box(x,.63,-14.55,.278,.065,.278,0xcebda8);
    }
  }
  for (const y of [.38,.547]) box(1,y,-14.55,40,.027,.034,iron);

  // Slatted timber benches facing the water.
  for (const x of [-14,-4.1,1.6,7.55,14]) {
    const z=-12.49;
    for (const dx of [-.33,.33]) {
      box(x+dx,.105,z,.035,.21,.21,iron);
      box(x+dx,.318,z+.103,.029,.29,.026,iron);
      box(x+dx,.018,z,.076,.034,.277,iron);
    }
    for (let i=0;i<4;i++) {
      box(x,.217,z-.102+i*.064,1.02,.029,.055,i%2 ? 0x925535 : 0x9f6540);
      box(x,.289+.054*i,z+.081,.996,.046,.024,i%2 ? 0xa86840 : 0x895638);
    }
  }

  // Root wells, low flowering shrubs and a dark soil border.
  for (const x of seafront) {
    const z=-12.05;
    box(x,.018,z,2.51,.044,.666,0x50452c);
    for (const side of [-1,1]) {
      box(x,.037,z+side*.33,2.58,.074,.052,0xb6aaa1);
      box(x+side*1.27,.037,z,.055,.074,.67,0xb6aaa1);
      for (let i=0;i<58;i++) {
        const dx=.29+rand()*.87;
        const dz=(rand()-.5)*.43;
        const r=.053+rand()*.081;
        const y=.11+rand()*.17-.16*Math.abs(dz);
        fixtures.add(foliage,x+dx*side,y,z+dz,r,r*1.24,r,
          i%3===0 ? 0x536133 : 0x657538,.4+rand()*.6+y);
        if (i%5===0) fixtures.add(foliage,x+dx*side,y+r*1.14,z+dz,.028,.019,.026,0xf4d4bf);
      }
    }
  }

  // Street lamps have a hexagonal lantern, copper collars and a finial.
  const lamps = [-13,-7.66,-3.68,3.7,8.65,13.7,19];
  for (const x of lamps) {
    const z=-11.94;
    for (const [y,h,r,metal] of [
      [.035,.07,.115,iron],[.177,.248,.081,iron],[.32,.047,.083,brass],
      [1.032,1.419,.035,iron],[1.72,.054,.069,brass],[1.776,.064,.11,iron],
      [2.082,.037,.183,iron],[2.26,.073,.022,brass],
    ]) fixtures.add(tube,x,y,z,r,h,r,metal);
    light.add(glass,x,1.934,z,.14,.255,.14,0xffdc8a);
    fixtures.add(crown,x,2.165,z,.218,.158,.218,iron);
    for (let i=0;i<6;i++) {
      const a=tau*i/6;
      box(x+Math.sin(a)*.124,1.935,z+Math.cos(a)*.124,.018,.267,.018,iron);
    }
  }

  // Two vending machines with recessed display, individual drink cans and return slot.
  for (const x of [-9.3,-8.63]) {
    const z=-13.987;
    const enamel=x < -9 ? 0xc92923 : 0xeee8d4;
    box(x,.495,z,.65,.947,.39,enamel);
    box(x,.036,z,.618,.072,.354,iron);
    box(x,.723,z+.2,.591,.413,.014,0x253d49);
    light.add(cube,x,.72,z+.211,.559,.372,.008,0xc7edff,.29);
    for (let j=0;j<3;j++) {
      const y=.617+j*.119;
      box(x,y-.046,z+.23,.56,.029,.031,0x244554);
      for (let i=0;i<9;i++) {
        const dx=x+(i-4)*.059;
        const color=[0xb2d0e0,0xea4940,0xe99329,0x4caa85,0x3974bb][(i+j*2)%5];
        fixtures.add(tube,dx,y,z+.231,.02,.073,.02,color);
        light.add(cube,dx,y-.045,z+.247,.022,.008,.005,0x78dfff,.54);
      }
    }
    box(x+.168,.4,z+.205,.175,.175,.023,iron);
    light.add(cube,x+.165,.437,z+.219,.117,.032,.006,0x7edacc,.32);
    box(x+.18,.371,z+.226,.086,.026,.016,brass);
    box(x,.156,z+.2,.393,.121,.023,iron);
    box(x,.178,z+.214,.352,.053,.018,0x676363);
  }

  // Vertex-faded ground contact and amber pools, clipped to the footpath.
  function wash(shadow: boolean) {
    const xyz: number[] = [], colors: number[] = [], ix: number[] = [];
    const glow = (x:number,z:number,w:number,d:number,strength:number) => {
      const start=xyz.length/3;
      const point=(dx:number,dz:number,alpha:number) => {
        xyz.push(x+dx,.004,THREE.MathUtils.clamp(z+dz,-14.39,-11.553));
        colors.push(1,.52,.18,alpha);
      };
      point(0,0,strength);
      for (let i=0;i<24;i++) {
        const a=tau*i/24;
        point(Math.cos(a)*w,Math.sin(a)*d,0);
        ix.push(start,start+1+((i+1)%24),start+1+i);
      }
    };
    if (shadow) {
      for (const x of [-14,-4.1,1.6,7.55,14]) glow(x,-12.49,.826,.336,.67);
      for (const x of seafront) glow(x,-12.05,1.72,.69,.92);
      for (const x of lamps) glow(x,-11.94,.318,.318,.74);
      glow(-8.956,-13.99,1,.56,.83);
    } else {
      for (const x of lamps) glow(x,-12.12,1.93,1.92,.86);
      glow(-8.956,-13.71,1.21,.9,.42);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
    geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,4));
    geometry.setIndex(ix);
    return geometry;
  }
  return { path:floor.finish(), fixtures:fixtures.finish(), bulbs:light.finish(), shadows:wash(true), glow:wash(false) };
}

export default function Promenade() {
  const { period,rain }=useDrivingEnvironment();
  const data=useMemo(buildPromenade,[]);
  useEffect(()=>()=>Object.values(data).forEach(g=>g.dispose()),[data]);
  const amount=({day:0,dawn:.28,dusk:.68,night:1})[period];
  const brightness=.83+amount*10;
  return <group name="seaside-promenade">
    <mesh geometry={data.path} receiveShadow>
      <meshStandardMaterial vertexColors roughness={rain ? .42 : .89} color={rain ? "#c9c6c7" : "#ffffff"} />
    </mesh>
    <mesh geometry={data.fixtures} receiveShadow castShadow><meshLambertMaterial vertexColors /></mesh>
    <mesh geometry={data.bulbs}><meshBasicMaterial vertexColors color={[brightness,brightness,brightness]} /></mesh>
    <mesh geometry={data.shadows} renderOrder={1}>
      <meshBasicMaterial transparent vertexColors color="#000000" depthWrite={false} />
    </mesh>
    <mesh geometry={data.glow} visible={amount>0} renderOrder={2}>
      <meshBasicMaterial transparent vertexColors blending={THREE.AdditiveBlending} depthWrite={false}
        opacity={amount*amount*.27} />
    </mesh>
  </group>;
}
