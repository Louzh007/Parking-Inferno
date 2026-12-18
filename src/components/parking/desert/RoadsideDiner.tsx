import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getLighting, useDrivingEnvironment } from "../../../config/drivingEnvironment";

type Tile = [number, number, number, number];
const marquee: Tile = [0, 0, 1024, 288];
const glass: Tile = [0, 296, 1024, 248];
const counter: Tile = [0, 552, 256, 208];
const open: Tile = [264, 552, 500, 208];
const fuel: Tile = [772, 552, 252, 208];

// Sign lettering, pendant lights, booths and the pump face share a single atlas.
function dinerAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const c = canvas.getContext("2d")!;
  const rect = (x:number,y:number,w:number,h:number,color:string | CanvasGradient) => {
    c.fillStyle = color;
    c.fillRect(x,y,w,h);
  };
  c.textAlign = "center";
  c.textBaseline = "middle";
  rect(0,0,1024,768,"#1f171a");
  c.lineWidth = 5;
  c.strokeStyle = "#ff724c";
  c.shadowColor = "#ff2708";
  c.shadowBlur = 21;
  c.strokeRect(16,16,992,256);
  c.fillStyle = "#ffcc98";
  c.font = '900 245px "Arial Black", sans-serif';
  c.lineJoin = "round";
  for (const [i, letter] of [..."DINER"].entries()) {
    c.lineWidth = 16;
    c.strokeText(letter, 132+i*190, 158);
    c.fillText(letter, 132+i*190, 158);
    c.lineWidth = 3;
    c.strokeStyle = "#fff0b9";
    c.strokeText(letter, 132+i*190, 158);
    c.strokeStyle = "#ff724c";
  }
  c.shadowBlur = 0;

  c.save();
  c.translate(0,296);
  const wall = c.createLinearGradient(0,0,0,248);
  wall.addColorStop(0,"#181519");
  wall.addColorStop(.37,"#95603a");
  wall.addColorStop(1,"#1c2022");
  rect(0,0,1024,248,wall);
  for(let x=0;x<1024;x+=32) rect(x,0,2,220,"#49292b");
  for(let x=0;x<1024;x+=128) {
    rect(x+6,67,116,83,"#381e23");
    rect(x+12,73,104,71,"#be8361");
    rect(x+15,76,98,65,"#3d3c35");
    for(let row=0;row<4;row++) rect(x+27,85+row*12,46+13*Math.sin(x+row),3,"#dfb993");
  }
  rect(0,157,1024,12,"#edb272");
  rect(0,170,1024,78,"#42312f");
  for(let x=128;x<1024;x+=256) {
    const halo = c.createRadialGradient(x,74,0,x,74,140);
    halo.addColorStop(0,"#ffdf8b");
    halo.addColorStop(.4,"#ff923693");
    halo.addColorStop(1,"#ce4f1500");
    rect(x-128,0,256,220,halo);
    rect(x-2,0,4,48,"#392728");
    c.fillStyle="#9b301b";
    c.beginPath();
    c.arc(x,64,32,Math.PI,2*Math.PI);
    c.fill();
    rect(x-32,64,64,11,"#fff7bf");
    rect(x-7,190,14,58,"#221820");
    rect(x-75,184,150,10,"#dcaa7a");
    for (const side of [-1,1]) {
      rect(x+side*94-21,145,42,100,"#802c20");
      rect(x+side*94-21,145,42,5,"#eb7840");
      rect(x+side*94-21,200,42,48,"#571d21");
      rect(x+side*32,163,9,21,"#e0c4a2");
    }
    rect(x-6,154,12,30,"#8a2815");
    rect(x-3,145,6,9,"#e0b591");
  }
  for(let x=0;x<1024;x+=256) rect(x,0,6,248,"#261817");
  for(let y=0;y<46;y+=10) rect(0,y,1024,4,"#372521");
  c.restore();

  rect(...counter,"#efd9ac");
  c.font = "bold 41px monospace";
  c.fillStyle = "#352524";
  c.fillText("$ 13.69",128,605);
  c.fillText("  4.824",128,662);
  rect(14,694,228,6,"#352524");
  c.font = "bold 24px sans-serif";
  c.fillText("UNLEADED",128,725);
  c.strokeStyle = "#51cfbd";
  c.lineWidth = 9;
  c.strokeRect(279,567,470,178);
  c.font = "bold 138px sans-serif";
  c.fillStyle = "#f78463";
  c.fillText("OPEN",514,667);
  rect(...fuel,"#d52e18");
  c.fillStyle = "#ffe4b9";
  c.font = "italic bold 99px sans-serif";
  c.fillText("GAS",898,664);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function buildDiner() {
  const solid: THREE.BufferGeometry[] = [];
  const neon: THREE.BufferGeometry[] = [];
  const print: THREE.BufferGeometry[] = [];
  const dark = "#343235", alloy = "#c3b7a1", red = "#b62e21", teal = "#387573";
  function add(g: THREE.BufferGeometry, color:string, light=false) {
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count*3);
    for (let i=0;i<colors.length;i+=3) rgb.toArray(colors,i);
    g.setAttribute("color",new THREE.BufferAttribute(colors,3));
    (light ? neon : solid).push(g);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,light=false) {
    add(new THREE.BoxGeometry(w,h,d).translate(x,y,z),color,light);
  }
  function panel(tile:Tile,x:number,y:number,z:number,w:number,h:number,rotation=0,brightness=1) {
    const g = new THREE.PlaneGeometry(w,h).rotateY(rotation).translate(x,y,z);
    const [u,v,tw,th] = tile;
    const uv=g.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setXY(i,
      (u+4+(tw-8)*uv.getX(i))/1024,
      1-(v+4+(th-8)*(1-uv.getY(i)))/768);
    g.setAttribute("color",new THREE.BufferAttribute(new Float32Array(12).fill(brightness),3));
    print.push(g);
  }
  // Foundation, corrugated skirt, window bands and the entrance.
  box(0,.06,.25,9.53,.12,5.05,"#968376");
  box(0,.032,2.89,1.8,.064,.25,"#a99a86");
  box(0,.92,0,9,1.6,4,teal);
  box(0,.24,0,9.09,.2,4.09,"#492e2b");
  box(0,.46,0,9.05,.27,4.05,red);
  for (const y of [.35,.42,.49,.56,.65,1.52]) box(0,y,0,9.1,.023,4.1,alloy);
  for(const side of [-1,1]) {
    panel(glass,side*2.5,1.09,2.012,3.8,.84);
    panel(glass,side*4.512,1.09,0,3.8,.84,side*Math.PI/2);
    for(let j=0;j<=4;j++) {
      box(side*(.6+j*.95),1.09,2.033,.047,.87,.064,alloy);
      box(side*4.53,1.09,-1.9+j*.95,.065,.87,.047,alloy);
    }
    box(side*2.5,1.33,2.04,3.8,.028,.06,dark);
    box(side*4.54,1.33,0,.06,.028,3.8,dark);
    box(side*.25,.82,2.072,.47,1.34,.05,dark);
    box(side*.25,.87,2.105,.405,1.13,.025,"#604339");
    box(side*.066,.73,2.16,.022,.32,.05,alloy);
    box(side*.55,.85,2.09,.055,1.48,.09,alloy);
    box(side*4.43,.94,2.57,.078,1.64,.078,red);
    box(side*.85,.94,2.57,.058,1.64,.058,alloy);
  }
  panel(open,0,1.24,2.135,.82,.325,0,2);

  // Stepped canopy, stainless rails, pinstripe lighting and rooftop vent boxes.
  box(0,1.66,.18,9.82,.105,5.16,dark);
  box(0,1.81,.18,9.86,.205,5.2,red);
  box(0,1.96,.18,9.94,.096,5.28,alloy);
  box(0,2.021,.18,9.78,.04,5.13,"#736359");
  box(0,1.783,.18,9.9,.042,5.24,"#ff5429",true);
  for(const x of [-3,2.65]) {
    box(x,2.19,-.93,1.22,.38,.93,"#928f84");
    box(x,2.408,-.93,1.3,.064,1,dark);
    for(let j=0;j<4;j++) box(x,2.095+.07*j,-.46,.96,.035,.025,dark);
    add(new THREE.CylinderGeometry(.22,.22,.022,12).translate(x,2.45,-.93),"#575350");
  }
  for (const x of [-1.16,1.16]) box(x,2.27,1.72,.095,.51,.09,dark);
  box(0,2.76,1.72,3.55,1.04,.19,"#772c22");
  panel(marquee,0,2.76,1.824,3.49,.98,0,1.5);
  // A tall turquoise pylon with a mid-century atomic star.
  box(-2.12,2.8,1.73,.62,1.54,.26,teal);
  for(const side of [-1,1]) box(-2.12+side*.253,2.72,1.877,.033,1.27,.035,"#66e3ce",true);
  for(let i=0;i<4;i++) {
    const ray = new THREE.BoxGeometry(.037,i%2 ? .77 : 1.13,.024);
    add(ray.rotateZ(.19+Math.PI*i/4).translate(-2.12,3.47,1.91),"#ffb752",true);
  }
  add(new THREE.SphereGeometry(.14,12,7).translate(-2.12,3.47,1.92),"#fff1ae",true);

  // Two vintage pumps share an island. Hoses are baked into the same rigid mesh.
  box(6.75,.047,3,3.1,.094,.81,"#948277");
  for(const x of [5.8,7.7]) {
    box(x,.153,3,.56,.117,.45,dark);
    box(x,.402,3,.478,.414,.355,red);
    box(x,.69,3,.493,.39,.381,alloy);
    box(x,.904,3,.51,.07,.4,red);
    box(x,.704,3.195,.39,.293,.04,dark);
    panel(counter,x,.704,3.219,.348,.256);
    panel(fuel,x,.358,3.183,.31,.194,0,.72);
    box(x,.965,3,.087,.12,.1,dark);
    add(new THREE.CylinderGeometry(.14,.14,.092,16).rotateX(Math.PI/2).translate(x,1.115,3),"#ffd78c",true);
    const hose = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x+.22,.8,3), new THREE.Vector3(x+.382,.743,3),
      new THREE.Vector3(x+.415,.29,3.052), new THREE.Vector3(x+.285,.186,3.16),
      new THREE.Vector3(x+.256,.56,3.127),
    ]);
    add(new THREE.TubeGeometry(hose,17,.019,5),dark);
    box(x+.261,.604,3.12,.052,.23,.082,dark);
  }
  return {solid:mergeGeometries(solid), neon:mergeGeometries(neon), print:mergeGeometries(print), map:dinerAtlas()};
}

export default function RoadsideDiner() {
  const diner = useMemo(buildDiner,[]);
  const lights = getLighting(useDrivingEnvironment(), "desert").windows;
  useLayoutEffect(()=>()=> {
    diner.solid.dispose();
    diner.print.dispose();
    diner.neon.dispose();
    diner.map.dispose();
  },[diner]);
  const trim = .92 + lights*2.6;
  const signs = .67 + lights*.92;
  return <group name="roadside-diner">
    <mesh geometry={diner.solid} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={.66} metalness={.18} />
    </mesh>
    <mesh geometry={diner.print}>
      <meshBasicMaterial vertexColors map={diner.map} color={[signs,signs,signs]} />
    </mesh>
    <mesh geometry={diner.neon}>
      <meshBasicMaterial vertexColors color={[trim,trim,trim]} />
    </mesh>
  </group>;
}
