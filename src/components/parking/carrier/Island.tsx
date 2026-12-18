import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { barrierMaterials } from "../concreteMaterials";

type Point = [number, number, number];
const iron = 0x414956, trim = 0x636f78, plate = 0x89949d, rim = 0xb3babb;
const chalk = 0xe6e3ce, red = 0xad3927, rubber = 0x1f2b36;

// All the fixed detailing shares a single indexed mesh. Each vertex carries a
// separate lamp tint so the bridge can switch shifts without rebuilding it.
function buildIsland() {
  const xyz: number[] = [], normals: number[] = [], indices: number[] = [];
  const colors: number[] = [], lamps: number[] = [], uvs: number[] = [];
  const cube = new THREE.BoxGeometry();
  const cylinder = new THREE.CylinderGeometry(1,1,1,12);
  const cap = new THREE.SphereGeometry(1,12,5,0,Math.PI*2,0,Math.PI/2);
  const p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), up = new THREE.Vector3(0,1,0);
  const tint = new THREE.Color();
  let seed = 719;
  const rand = () => (seed = seed*16807%2147483647)/2147483647;
  function vertex(x:number, y:number, z:number, light:number) {
    const ao = (y<.13 ? .51 : 1) * (n.y<-.1 ? .48 : 1);
    xyz.push(x,y,z);
    normals.push(n.x,n.y,n.z);
    colors.push(tint.r*ao,tint.g*ao,tint.b*ao);
    lamps.push(tint.r*light,tint.g*light,tint.b*light);
    uvs.push((x+z)*.59, (y*.59+z*n.y*.2)%1);
  }
  function part(shape:THREE.BufferGeometry, color:number, x:number, y:number, z:number,
    w:number, h:number, d:number, light=0) {
    const first=xyz.length/3;
    tint.setHex(color).multiplyScalar(.91+.17*rand());
    for(let i=0;i<shape.attributes.position.count;i++) {
      p.fromBufferAttribute(shape.attributes.position,i);
      p.set(p.x*w,p.y*h,p.z*d).applyQuaternion(rotation);
      n.fromBufferAttribute(shape.attributes.normal,i).applyQuaternion(rotation);
      vertex(x+p.x,y+p.y,z+p.z,light);
    }
    for(const i of shape.index!.array) indices.push(first+i);
    rotation.identity();
  }
  function box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,light=0) {
    part(cube,c,x,y,z,w,h,d,light);
  }
  function line(c:number,a:Point,b:Point,r:number) {
    p.set(...a);
    q.set(...b).sub(p);
    const l=q.length();
    rotation.setFromUnitVectors(up,q.normalize());
    part(cube,c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,l,r);
  }
  function pole(c:number,x:number,y:number,z:number,r:number,h:number) {
    part(cylinder,c,x,y,z,r,h,r);
  }
  function dome(x:number,y:number,z:number,r:number) {
    pole(iron,x,y+.07,z,r*1.1,.14);
    pole(rim,x,y+.13+r*.38,z,r,r*.76);
    part(cap,0xd4d9da,x,y+.13+r*.76,z,r,r*1.1,r);
    pole(trim,x,y+.16,z,r*1.03,.03);
  }
  // Chamfered galleries with glass inclined outwards and individual panes.
  function gallery(z:number,y:number,w:number,d:number,h:number,c:number,flare=0,rail=false) {
    const ring=(s:number):Point[]=>{
      const a=w*.5+s,b=d*.5+s, t=Math.min(.36,w*.19,d*.19);
      return [[a,y,z+b-t],[a-t,y,z+b],[-a+t,y,z+b],[-a,y,z+b-t],
        [-a,y,z-b+t],[-a+t,y,z-b],[a-t,y,z-b],[a,y,z-b+t]];
    };
    const lower=ring(0), upper=ring(flare);
    upper.forEach(v=>v[1]+=h);
    const mix=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1],a[2]+(b[2]-a[2])*t];
    for(let i=0;i<8;i++) {
      const j=(i+1)%8;
      const a=lower[i],b=lower[j],u=upper[i],v=upper[j];
      const length=Math.hypot(a[0]-b[0],a[2]-b[2]);
      const count=flare ? Math.max(1,Math.round(length/.43)) : 1;
      for(let k=0;k<count;k++) {
        const left=mix(a,b,k/count), right=mix(a,b,(k+1)/count);
        const top=mix(u,v,k/count), end=mix(u,v,(k+1)/count);
        const warm=flare && rand()<.22;
        tint.setHex(warm ? 0x997445 : c).multiplyScalar(.83+.22*rand());
        n.set(top[0]-left[0],h,top[2]-left[2]).cross(q.set(right[0]-left[0],0,right[2]-left[2])).normalize();
        const start=xyz.length/3;
        for(const point of [left,top,end,right]) vertex(...point,warm ? .89 : 0);
        indices.push(start,start+1,start+2,start,start+2,start+3);
        if(flare) line(rim,left,top,.039);
      }
      if(rail) {
        for(const dy of [.18,.37]) line(trim,[u[0],u[1]+dy,u[2]],[v[0],v[1]+dy,v[2]],.018);
        const steps=Math.ceil(length/.64);
        for(let k=0;k<steps;k++) {
          const at=mix(u,v,k/steps);
          box(trim,at[0],at[1]+.19,at[2],.022,.38,.022);
        }
      }
    }
    for(const face of [lower,upper]) {
      const first=xyz.length/3;
      n.set(0,face===upper?1:-1,0);
      tint.setHex(c);
      for(const corner of face) vertex(...corner,0);
      for(let k=1;k<7;k++) {
        if(face===upper) indices.push(first,first+k+1,first+k);
        else indices.push(first,first+k,first+k+1);
      }
    }
  }

  gallery(0,0,3.26,7.54,2.96,plate);
  gallery(0,.01,3.32,7.58,.13,iron);
  gallery(0,2.73,3.38,7.61,.1,trim);
  // Recessed doors, vents, service lockers and exposed downpipes.
  for(const s of [-1,1]) {
    for(const z of [-3.22,-1.92,1.5,3.18]) {
      box(iron,s*1.646,.62,z,.065,1.21,.62);
      box(plate,s*1.677,.62,z,.044,1.14,.55);
      box(iron,s*1.713,.63,z+.15,.025,.036,.106);
      box(rubber,s*1.709,1.0,z,.018,.124,.26);
      box(iron,s*1.719,1.39,z,.19,.106,.29);
      box(0xffcc8b,s*1.729,1.347,z,.172,.062,.21,4.8);
    }
    for(const z of [-2.63,-2.47,2.36,2.5]) {
      pole(trim,s*1.696,1.42,z,.045,2.8);
      for(const y of [.19,1.12,2.38]) pole(iron,s*1.696,y,z,.061,.054);
    }
    for(const z of [-2.92,2.93]) {
      box(rubber,s*1.656,2.07,z,.054,.62,.72);
      for(let k=0;k<7;k++) box(trim,s*1.69,1.81+k*.087,z,.09,.042,.73);
    }
    for(const z of [-1.38,2.04]) {
      box(red,s*1.751,.425,z,.21,.71,.35);
      box(chalk,s*1.861,.59,z,.015,.095,.22);
    }
    for(const x of [-.97,.96]) {
      box(iron,x,.604,s*3.79,.58,1.208,.08);
      box(plate,x,.6,s*3.84,.5,1.12,.04);
      box(red,x,.63,s*3.876,.31,.138,.017);
    }
    for(const x of [-.34,.34]) box(trim,x,1.49,3.842,.04,2.97,.04);
  }
  for(let k=0;k<16;k++) box(trim,0,.14+k*.181,3.86,.695,.029,.028);
  // Oversized stencilled level number on the deck-facing wall.
  for(const z of [.57,.03,-.72]) box(chalk,1.642,1.59,z,.019,1.4,.164);
  for(const y of [.97,2.21]) box(chalk,1.642,y,-.346,.019,.16,.61);
  line(chalk,[1.644,2.23,.53],[1.644,2.01,.817],.111);
  for(let k=0;k<9;k++) box(plate,1.655,.979+k*.155,-.049,.01,.019,1.51);
  for(const s of [-1,1]) {
    for(const z of [-3.02,-2.03,-.72,.63,1.74,2.9]) {
      line(trim,[1.625*s,2.28,z],[2.078*s,2.96,z],.085);
    }
  }
  gallery(0,2.924,4.32,8.13,.122,trim,0,true);
  gallery(.16,3.04,3.52,7.36,.416,plate);
  gallery(.16,3.44,3.52,7.36,.425,0x243d4c,.14);
  gallery(.16,3.86,3.93,7.69,.12,trim);
  gallery(1.08,3.98,3.8,6.02,.31,plate);
  gallery(1.08,4.29,3.8,6.02,.46,0x162c38,.17);
  gallery(1.08,4.75,4.48,6.75,.118,trim,0,true);
  for(const x of [-1.5,-.49,.49,1.5]) {
    box(iron,x,4.732,4.406,.178,.218,.18);
    box(0xffe7ba,x,4.74,4.501,.124,.136,.041,5.8);
  }
  // Rooftop silhouettes, mast and thin stays against the sky.
  gallery(-2.55,3.956,2.31,2.08,1.407,trim);
  gallery(-2.55,5.34,2.61,2.38,.11,iron,0,true);
  gallery(.2,4.86,1.6,2.65,.89,plate);
  for(const s of [-1,1]) {
    dome(1.57*s,4.86,1.41,.284);
    dome(1.57*s,4.86,3.26,.304);
    dome(.638*s,5.45,-2.69,.359);
  }
  dome(0,4.86,3.15,.498);
  box(plate,0,6.995,.13,.59,2.704,.63);
  for(const y of [6.57,8.02]) {
    gallery(.13,y,2.5,1.67,.099,trim,0,true);
    for(const s of [-1,1]) line(iron,[.29*s,y-.71,.16],[1.125*s,y,.16],.083);
  }
  pole(iron,0,8.96,.14,.054,1.8);
  pole(trim,.69,8.704,.06,.018,1.32);
  pole(iron,-.78,8.72,.16,.024,1.26);
  box(trim,0,8.88,.12,1.91,.039,.049);
  for(const s of [-1,1]) {
    line(iron,[.13*s,9.68,.16],[1.93*s,4.88,4.22],.011);
    line(iron,[.72*s,8.19,.14],[1.14*s,5.45,-3.5],.013);
    line(iron,[.81*s,8.19,.14],[1.86*s,4.89,-1.96],.009);
    box(0xff3b22,.953*s,8.912,.122,.059,.071,.061,5);
    box(0xff4b21,1.18*s,6.72,.13,.065,.115,.072,5);
  }
  box(0xff4433,0,9.899,.144,.109,.129,.11,7);

  for(const shape of [cube,cylinder,cap]) shape.dispose();
  const g=new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  g.setAttribute("lamp",new THREE.Float32BufferAttribute(lamps,3));
  return g;
}

export default function Island() {
  const period=useDrivingEnvironment(s=>s.period);
  const geometry=useMemo(buildIsland,[]);
  const {mat,power}=useMemo(()=>{
    const mat=new THREE.MeshLambertMaterial({vertexColors:true,map:barrierMaterials().concrete.map});
    const power=new THREE.Uniform(1);
    mat.onBeforeCompile=shader=>{
      shader.uniforms.islandPower=power;
      shader.vertexShader="attribute vec3 lamp; varying vec3 source, local;\n"+shader.vertexShader
        .replace("#include <begin_vertex>","#include <begin_vertex>\n source=lamp; local=position;");
      shader.fragmentShader="uniform float islandPower; varying vec3 source, local;\n"+shader.fragmentShader
        .replace("#include <opaque_fragment>",`
          // Warm spill on the doors beneath the weather hoods.
          vec4 offset=abs(local.z - vec4(-3.22,-1.92,1.5,3.18));
          float dx=min(min(offset.x,offset.y),min(offset.z,offset.w));
          float dy=1.34-local.y;
          float spot=1.-smoothstep(.1,.92,length(vec2(dx*1.8,dy)));
          spot*=smoothstep(-.03,.09,dy)*step(1.6,abs(local.x));
          outgoingLight=outgoingLight*1.56+islandPower*(source+spot*vColor.rgb*vec3(.96,.56,.21));
          #include <opaque_fragment>
        `);
    };
    return {mat,power};
  },[]);
  useLayoutEffect(()=>{ power.value={dawn:.64,day:.13,dusk:1,night:1.06}[period]; },[period,power]);
  useEffect(()=>()=>{ geometry.dispose(); mat.dispose(); },[geometry,mat]);
  return <mesh name="island" geometry={geometry}
    material={mat} castShadow receiveShadow />;
}
