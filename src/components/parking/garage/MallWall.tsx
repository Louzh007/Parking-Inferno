import { shoppingCart } from "./shoppingCart";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

// A single, mipmapped sign atlas. The lower half is shared by both exit doors.
function wayfinding() {
  const image=document.createElement("canvas");
  image.width=1024;
  image.height=256;
  const ctx=image.getContext("2d")!;
  const label=(s:string,x:number,y:number,size:number,color="#fff6db")=>{
    ctx.fillStyle=color;
    ctx.font='bold '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(s,x,y);
  };
  ctx.fillStyle="#1a1d1f";
  ctx.fillRect(0,0,1024,256);
  label("商场入口",182,75,63);
  label("MALL ENTRANCE",185,107,27);
  label("直梯",720,75,63);
  label("ELEVATORS",722,107,26);
  ctx.lineWidth=7;
  ctx.lineJoin="round";
  ctx.strokeStyle="#fff6db";
  for(const x of [77,605]) {
    ctx.beginPath();
    ctx.roundRect(x,26,78,78,9);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(85,82);
  ctx.lineTo(101,82);
  ctx.lineTo(128,48);
  ctx.lineTo(146,48);
  ctx.stroke();
  for(const x of [630,658]){
    ctx.beginPath();
    ctx.arc(x,47,7,0,Math.PI*2);
    ctx.fill();
    ctx.fillRect(x-8,57,16,25);
    ctx.fillRect(x-7,82,5,13);
    ctx.fillRect(x+2,82,5,13);
  }
  ctx.fillStyle="#0d7943";
  ctx.fillRect(0,128,512,128);
  label("安全出口  EXIT",25,216,69,"#ddffe0");
  ctx.fillStyle="#921b20";
  ctx.fillRect(512,128,512,128);
  label("消 火 栓",590,225,88);
  const atlas=new THREE.CanvasTexture(image);
  atlas.colorSpace=THREE.SRGBColorSpace;
  atlas.anisotropy=4;
  return atlas;
}

function build() {
  const xyz:number[]=[], normal:number[]=[], colors:number[]=[], shine:number[]=[], index:number[]=[];
  const signs:number[]=[], uv:number[]=[], faces:number[]=[];
  const cube=new THREE.BoxGeometry(), drum=new THREE.CylinderGeometry(1,1,1,12);
  const tint=new THREE.Color();
  const black=0x27272a, trim=0x646467, steel=0xa3a3a1, cream=0xe9e8e0, gold=0xe1a424, red=0xb91e25;
  // z is measured into the parking lot from the entrance threshold.
  function part(c:number,x:number,y:number,z:number,w:number,h:number,d:number,emission=0,shape:THREE.BufferGeometry=cube) {
    const first=xyz.length/3;
    tint.setHex(c);
    const {position:p,normal:n}=shape.attributes;
    for(let i=0;i<p.count;i++){
      const py=y+p.getY(i)*h;
      xyz.push(x+p.getX(i)*w,py,z+p.getZ(i)*d);
      normal.push(n.getX(i),n.getY(i),n.getZ(i));
      const ao=py<.08 ? .67 : .97+.03*n.getY(i);
      colors.push(tint.r*ao,tint.g*ao,tint.b*ao);
      shine.push(emission);
    }
    for(const i of shape.index!.array) index.push(first+i);
  }
  function post(c:number,x:number,y:number,z:number,r:number,h:number){
    part(c,x,y,z,r,h,r,0,drum);
  }
  function sign(x:number,y:number,z:number,w:number,h:number,tile:"mall"|"exit"|"fire"){
    const l=x-w/2, r=x+w/2, b=y-h/2, t=y+h/2;
    const i=signs.length/3;
    signs.push(l,b,z,r,b,z,r,t,z,l,t,z);
    const u=tile==="fire"?.51:.01,v=tile==="mall"?.52:.02,U=tile==="exit"?.49:.99;
    uv.push(u,v,U,v,U,v+.46,u,v+.46);
    faces.push(i,i+1,i+2,i,i+2,i+3);
  }

  // Concrete spans, emergency doors with panic bars and recessed fire cabinets.
  for(const s of [-1,1]){
    const mid=s*6.975;
    part(cream,mid,3.295,-.07,9.05,4.71,.14);
    part(gold,mid,.515,-.07,9.05,.85,.14);
    part(black,mid,.045,-.068,9.05,.09,.15);
    for(const u of [6.4,9.65]) part(steel,s*u,2.81,.002,.016,5.62,.008);
    const x=3.74*s;
    part(trim,x,.717,.023,1.32,1.434,.06);
    for(const side of [-1,1]){
      part(0xa9a89f,x+side*.31,.69,.07,.607,1.38,.04);
      part(0x454444,x+side*.198,1.013,.094,.137,.388,.01);
      part(0x202128,x+side*.198,1.013,.101,.113,.361,.01);
      part(trim,x+side*.31,.565,.103,.525,.082,.05);
      part(steel,x+side*.31,.58,.13,.455,.035,.045);
      part(0x898882,x+side*.31,.086,.092,.607,.166,.008);
    }
    part(black,x,1.565,.043,.62,.172,.1);
    sign(x,1.565,.097,.58,.138,"exit");
    const f=s*5.48;
    part(0x842329,f,.683,.05,.55,.77,.1);
    part(red,f,.683,.11,.51,.73,.029);
    sign(f,.795,.127,.454,.114,"fire");
    part(steel,f+s*.188,.62,.139,.03,.121,.019);
    post(red,f-s*.458,1.45,.052,.02,2.9);
    part(red,f-s*.458,1.265,.08,.13,.13,.1);
    post(red,s*2.69,.187,.093,.072,.326);
    post(black,s*2.69,.359,.093,.037,.039);
    part(black,s*2.69,.395,.095,.142,.028,.04);
    part(cream,s*2.69,.215,.161,.081,.102,.02);
  }
  part(cream,0,3.65,-.07,4.9,4,.14);
  part(black,0,1.996,.045,5.015,.674,.182);
  sign(0,1.996,.14,4.967,.63,"mall");

  // A shallow tiled lobby beyond the glazing. Local emission gives the elevators
  // depth and a warm glow with no additional lights or reflection passes.
  part(0xffe6bb,0,1.14,-2.66,5,2.28,.09,.79);
  part(0xffefd2,0,1.942,-1.32,4.9,.038,2.65,.8);
  part(0xffe8bf,0,.006,-1.32,4.9,.012,2.64,1.12);
  for(let i=-3;i<=3;i++) part(0xb49d82,i*.665,.014,-1.32,.009,.002,2.64,.5);
  for(let i=0;i<4;i++) part(0xb5987e,0,.014,-.16-i*.665,4.9,.002,.009,.5);
  for(const s of [-1,1]){
    part(0xfde3b8,s*2.45,.965,-1.33,.04,1.93,2.64,.8);
    const x=s*.98;
    part(0x6e6151,x,.772,-2.58,1.39,1.544,.094,.49);
    for(const t of [-1,1]) {
      part(t===s?0xb9aa94:0xb2a490,x+t*.31,.725,-2.523,.611,1.45,.03,.43);
      part(0xe0cdb3,x+t*.684,.766,-2.517,.044,1.531,.051,.46);
    }
    part(black,x,1.649,-2.59,.268,.122,.097);
    part(0xffc163,x,1.65,-2.534,.063,.05,.02,1.7);
    part(0xffedc2,x,1.895,-1.27,.94,.055,.45,2.9);
    part(0x9d978b,s*.155,.715,-2.585,.119,.37,.074,.34);
    part(0xffc680,s*.155,.764,-2.541,.04,.04,.02,2.5);
  }
  for(let i=-4;i<=4;i++) {
    part(trim,i*.607,.837,-.017,.047,1.661,.08,.19);
    part(steel,i*.607-.012,.837,.025,.012,1.61,.008,.32);
  }
  for(const y of [.042,1.37,1.645]) part(trim,0,y,-.005,4.9,.057,.084,.15);
  for(const x of [-1.27,-1.16,1.16,1.27]) post(steel,x,.655,.075,.014,.425);
  part(0xaea99b,0,.737,.003,4.86,.044,.01,.65);

  // Forecourt guard posts and nested wire shopping trolleys in their return bay.
  for(let i=-4;i<=4;i++) {
    const x=i*.67,z=3.18;
    post(trim,x,.018,z,.093,.036);
    post(gold,x,.276,z,.054,.512);
    for(const y of [.341,.436]) post(black,x,y,z,.056,.041);
    post(0xf8c05a,x,.533,z,.052,.019);
  }
  for(const x of [1.655,2.677]) {
    part(steel,x,.575,2,.031,.031,1.73);
    for(const z of [1.14,2.86]) post(steel,x,.288,z,.022,.575);
  }
  for(const x of [1.949,2.374]){
    for(let i=0;i<5;i++) shoppingCart(part,x,1.477+i*.25);
  }
  cube.dispose();
  drum.dispose();
  const mesh=new THREE.BufferGeometry();
  mesh.setIndex(index);
  mesh.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  mesh.setAttribute("normal",new THREE.Float32BufferAttribute(normal,3));
  mesh.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  mesh.setAttribute("spill",new THREE.Float32BufferAttribute(shine,1));
  const labels=new THREE.BufferGeometry();
  labels.setIndex(faces);
  labels.setAttribute("position",new THREE.Float32BufferAttribute(signs,3));
  labels.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  const material=new THREE.MeshLambertMaterial({vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.vertexShader="attribute float spill; varying float lit;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\n lit=spill;");
    shader.fragmentShader="varying float lit;\n"+shader.fragmentShader
      .replace("#include <opaque_fragment>","outgoingLight+=lit*vColor.rgb;\n#include <opaque_fragment>");
  };
  return {mesh,material,labels,atlas:wayfinding()};
}

export default function MallWall(){
  const {mesh,material,labels,atlas}=useMemo(build,[]);
  useEffect(()=>()=>{mesh.dispose();material.dispose();labels.dispose();atlas.dispose();},[mesh,material,labels,atlas]);
  return <group position-z={-11.43} name="mall-concourse">
    <mesh geometry={mesh} material={material} receiveShadow />
    <mesh geometry={labels}>
      <meshBasicMaterial map={atlas} color={[1.85,1.85,1.85]} toneMapped={false} />
    </mesh>
    <mesh position={[0,.83,-.024]}>
      <planeGeometry args={[4.85,1.62]} />
      <meshBasicMaterial color="#9ebacd" transparent opacity={.105} depthWrite={false} />
    </mesh>
  </group>;
}
