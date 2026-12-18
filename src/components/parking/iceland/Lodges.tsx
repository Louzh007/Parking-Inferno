import { useEffect, useLayoutEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SCENERY_LAYER } from "../sceneLayers";

type Point = [number, number, number];
const oak=0x784328, pine=0xaa7146, frame=0x472e25, slate=0x41414b;
const white=0xe5efff, warm=0xffda98;

// Lit panes and wood bounce are attributes of the static batch. This keeps
// the cottage windows and dozens of string lights out of the scene light list.
function cottages() {
  const xyz:number[]=[], normals:number[]=[], colors:number[]=[], lamps:number[]=[], indices:number[]=[];
  const cube=new THREE.BoxGeometry(), log=new THREE.CylinderGeometry(1,1,1,8);
  const ball=new THREE.SphereGeometry(1,8,5);
  const v=new THREE.Vector3(), n=new THREE.Vector3(), up=new THREE.Vector3(0,1,0);
  const rot=new THREE.Quaternion(), tint=new THREE.Color();
  const smoke:Point[]=[];
  let ox=0, seed=43;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  function part(shape:THREE.BufferGeometry,c:number,x:number,y:number,z:number,
    w:number,h:number,d:number,light=0){
    const k=xyz.length/3;
    tint.setHex(c).multiplyScalar(.88+rand()*.2);
    for(let i=0;i<shape.attributes.position.count;i++){
      v.fromBufferAttribute(shape.attributes.position,i);
      n.fromBufferAttribute(shape.attributes.normal,i);
      v.set(v.x*w,v.y*h,v.z*d).applyQuaternion(rot);
      n.set(n.x/w,n.y/h,n.z/d).normalize().applyQuaternion(rot);
      xyz.push(x+v.x+ox,y+v.y,z+v.z-16);
      normals.push(n.x,n.y,n.z);
      const ao=(n.y<-.1?.51:1)*(y+v.y<.25?.6:1);
      colors.push(tint.r*ao,tint.g*ao,tint.b*ao);
      const porch=Math.max(0,1-Math.hypot(x+v.x,(y+v.y-2)*.8,z+v.z-2.23)/2.9);
      lamps.push(light+porch*porch*3.2);
    }
    for(const i of shape.index!.array) indices.push(k+i);
    rot.identity();
  }
  function box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,light=0) {
    part(cube,c,x,y,z,w,h,d,light);
  }
  function beam(c:number,a:Point,b:Point,r:number,round=false){
    v.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const len=v.length();
    rot.setFromUnitVectors(up,v.normalize());
    part(round?log:cube,c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,len,r);
  }
  function garland(a:Point,b:Point,count:number,sag:number) {
    let last=a;
    for(let i=1;i<=count;i++){
      const t=i/count;
      const p:Point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-sag*4*t*(1-t),a[2]+(b[2]-a[2])*t];
      beam(frame,last,p,.017);
      box(warm,p[0],p[1]-.05,p[2],.051,.076,.051,6+rand()*6);
      last=p;
    }
  }
  for(ox of [-3,6]){
    // Overlapping cedar logs with protruding cross-notched ends.
    box(slate,0,.15,-.37,5.06,.4,4.04);
    for(let j=0;j<21;j++){
      const half=Math.min(2.61,(21-j)*.285);
      const y=.39+j*.146;
      for(const s of [-1,1]){
        beam(j%3?oak:pine,[-half,y,s*1.92-.37],[half,y,s*1.92-.37],.093,true);
        if(j<13) beam(ox<0?oak:0x654130,[2.42*s,y,-2.42],[2.42*s,y,1.68],.093,true);
      }
    }
    // Gable, fascia and a bank of soft snow over the projecting porch.
    for(const s of [-1,1]){
      const angle=Math.atan(.51);
      for(const [c,y,w,h,d] of [[frame,2.78,3.26,.16,5.22],[white,2.953,3.29,.207,5.28]]){
        rot.setFromAxisAngle(v.set(0,0,1),-s*angle);
        box(c,s*1.44,y,-.08,w,h,d);
      }
      for(let i=0;i<15;i++){
        part(ball,white,s*2.86,2.24,-2.53+i*.35,.14,.106+.068*rand(),.3);
      }
      beam(pine,[0,3.54,2.56],[s*2.87,2.08,2.56],.118);
      beam(pine,[0,3.39,2.48],[s*1.28,2.09,2.48],.104);
      box(oak,s*2.32,1.29,2.39,.16,1.98,.16);
      beam(pine,[s*2.32,1.62,2.39],[s*1.9,2.08,2.39],.085);
      garland([0,3.51,2.64],[s*2.84,2.05,2.64],12,.035);
      garland([s*2.86,2.05,2.46],[s*2.86,2.05,-2.51],14,.16);
      // Mullions and curtains on the front and side walls.
      for(const front of [true,false]){
        const pane=(c:number,u:number,y:number,w:number,h:number,offset:number,light=0)=>{
          if(front) box(c,1.49*s+u,y,1.66+offset,w,h,.072,light);
          else box(c,(2.53+offset)*s,y,-.32+u,.072,h,w,light);
        };
        pane(frame,0,1.29,1.14,1.01,0);
        pane(0xffad63,0,1.29,.948,.872,.047,front?2.4:1.68);
        for(const x of [-.43,-.33,.33,.43]) pane(0xe5904f,x,1.29,.076,.84,.056,1.12);
        for(const x of [-.16,.16]) pane(frame,x,1.29,.038,.91,.09);
        pane(frame,0,1.41,1,.048,.102);
        pane(pine,0,.78,1.21,.093,.1);
        pane(white,0,.855,1.18,.056,.112);
      }
      for(let i=0;i<=9;i++) box(oak,s*(.69+i*.18),.622,2.415,.052,.61,.052);
      box(pine,1.51*s,.936,2.415,1.76,.09,.112);
      box(white,1.51*s,1.003,2.415,1.76,.073,.116);
      box(pine,s*.66,.692,2.415,.114,.79,.114);
      box(white,s*.66,1.096,2.415,.145,.077,.145);
    }
    box(pine,0,2.1,2.42,5.11,.125,.154);
    box(oak,0,.28,2.02,4.97,.15,1.014);
    for(let i=0;i<4;i++){
      box(pine,0,.074+i*.081,3.08-i*.18,1.23,.084,.198);
      box(frame,0,.026+i*.081,3.08-i*.18,1.23,.039,.187);
    }
    box(frame,0,1.16,1.68,1.012,1.63,.1);
    for(let i=-3;i<=3;i++) box(pine,i*.112,1.124,1.749,.104,1.49,.052);
    box(frame,0,1.48,1.782,.586,.548,.039);
    box(warm,0,1.48,1.807,.49,.443,.022,1.16);
    for(const dx of [-.09,.09]) box(frame,dx,1.48,1.835,.031,.48,.04);
    box(warm,0,1.945,1.91,.28,.102,.167,7);
    part(ball,0xf6c978,.27,1.02,1.815,.049,.049,.049,.4);
    const cx=ox<0?1.25:-1.47;
    box(0x645550,cx,3.52,-1.15,.43,1.41,.482);
    for(let i=0;i<6;i++) box(0x4f4644,cx,3.42+i*.137,-1.15,.44,.022,.491);
    box(slate,cx,4.19,-1.15,.567,.137,.587);
    box(white,cx,4.28,-1.15,.573,.074,.592);
    smoke.push([ox+cx,4.26,-17.15]);
    for(let j=0;j<5;j++)for(let i=0;i<6-j;i++){
      const x=(ox<0?1:-1)*(2.88+(i+.5*j)*.106);
      beam(oak,[x,.071+j*.104,.2],[x,.071+j*.104,.68+rand()*.11],.059,true);
    }
  }
  ox=0;
  garland([-.15,2.05,2.43],[3.15,2.05,2.43],11,.59);
  for(const shape of [cube,log,ball]) shape.dispose();
  const g=new THREE.BufferGeometry();
  g.setIndex(indices);
  for(const [key,arr] of Object.entries({position:xyz,normal:normals,color:colors,bounce:lamps}))
    g.setAttribute(key,new THREE.Float32BufferAttribute(arr,key==="bounce"?1:3));
  return {g,smoke};
}

export default function Lodges(){
  const {g,smoke}=useMemo(cottages,[]);
  const period=useDrivingEnvironment(s=>s.period);
  const {material,power,clock}=useMemo(()=>{
    const power=new THREE.Uniform(1),clock=new THREE.Uniform(0);
    const material=new THREE.MeshLambertMaterial({vertexColors:true});
    material.onBeforeCompile=shader=>{
      shader.uniforms.lodgePower=power;
      shader.vertexShader="attribute float bounce; varying float spill;\n"+shader.vertexShader
        .replace("#include <begin_vertex>","#include <begin_vertex>\nspill=bounce;");
      shader.fragmentShader="uniform float lodgePower; varying float spill;\n"+shader.fragmentShader
        .replace("#include <opaque_fragment>",`
          outgoingLight+=vColor.rgb*vec3(1.,.83,.51)*spill*lodgePower;
          #include <opaque_fragment>
        `);
    };
    return {material,power,clock};
  },[]);
  const plumes=useMemo(()=>{
    const p=new THREE.BufferGeometry();
    const pos=smoke.flatMap(base=>Array.from({length:22},()=>base)).flat();
    p.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    return p;
  },[smoke]);
  useLayoutEffect(()=>{power.value={night:1,dusk:.8,dawn:.55,day:.105}[period];},[period,power]);
  useFrame(({clock:t})=>{clock.value=t.elapsedTime;});
  useEffect(()=>()=>{ g.dispose(); plumes.dispose();material.dispose(); },[g,plumes,material]);
  return <group>
    <mesh geometry={g} material={material} castShadow receiveShadow layers-mask={1<<SCENERY_LAYER} />
    <points geometry={plumes} frustumCulled={false} layers-mask={1<<SCENERY_LAYER}>
      <shaderMaterial transparent depthWrite={false} uniforms={{time:clock}} vertexShader={`
        uniform float time;
        varying float opacity;
        void main(){
          float i=float(gl_VertexID);
          float t=fract(time*.19+i*.04545+step(22.,i)*.56);
          vec3 p=position+vec3(t*(.94+.32*sin(i*3.8+t*8.)),2.6*t,t*.31*cos(i*5.));
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          gl_PointSize=(65.+590.*t)/max(gl_Position.w,1.);
          opacity=.19*(1.-t);
        }`} fragmentShader={`
          varying float opacity;
          void main(){
            float radius=length(gl_PointCoord-.5);
            gl_FragColor=vec4(.6,.64,.71,opacity*(1.-smoothstep(.0,.5,radius)));
          }`} />
    </points>
  </group>;
}
