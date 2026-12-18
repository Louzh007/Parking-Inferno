import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { hoistLanes, type Hoists, loadHalfDepth, loadHalfWidth } from "../../../config/roofLayout";
import { SCENERY_LAYER } from "../sceneLayers";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";

type Point = [number, number, number];
const ochre = 0xb98741, gold = 0xd3a354, oxide = 0x865232, steel = 0x394047, wire = 0x23262a;
const mastZ = -12.38, tip = 16.35, deck = 5.7, rigHeight = 2.05;

// Pack all steelwork in one indexed batch. The pendant has its own local origin at the hoist.
function frame() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const cube = new THREE.BoxGeometry();
  const up = new THREE.Vector3(0,1,0);
  const rotation = new THREE.Quaternion(), p = new THREE.Vector3(), tint = new THREE.Color();
  const normal = new THREE.Vector3(), start = new THREE.Vector3(), delta = new THREE.Vector3();
  function add(color:number, x:number, y:number, z:number, w:number, h:number, d:number) {
    const offset = positions.length / 3;
    // Vary weathering across individual lengths of steel, independent of camera motion.
    const wear = .91 + .08 * Math.sin(offset * 1.69);
    tint.setHex(color).multiplyScalar(wear);
    for (let i=0; i<cube.attributes.position.count; i++) {
      p.fromBufferAttribute(cube.attributes.position,i);
      const level = p.y;
      p.set(p.x*w,p.y*h,p.z*d).applyQuaternion(rotation);
      positions.push(x+p.x,y+p.y,z+p.z);
      normal.fromBufferAttribute(cube.attributes.normal,i).applyQuaternion(rotation);
      // Prebaked warm rim facing the illuminated site and ambient occlusion below joints.
      const value = .84 + normal.x*.19 + normal.y*.38 + normal.z*.33 + level*.23;
      colors.push(tint.r*value,tint.g*value,tint.b*value);
    }
    for (const i of cube.index!.array) indices.push(offset+i);
  }
  function box(c:number,x:number,y:number,z:number,w:number,h:number,d:number) {
    rotation.identity();
    add(c,x,y,z,w,h,d);
  }
  function strut(c:number, a:Point, b:Point, size:number, depth=size) {
    start.set(...a);
    delta.set(...b).sub(start);
    start.addScaledVector(delta,.5);
    const length = delta.length();
    rotation.setFromUnitVectors(up,delta.normalize());
    add(c,start.x,start.y,start.z,size,length+.25*size,depth);
  }
  function finish() {
    cube.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    return geometry;
  }
  return {box, strut, finish};
}

function structure() {
  const {box, strut, finish} = frame();
  const sides = [-1,1];
  // Four-post lattice mast, landings and a ladder in the inner shaft.
  for (const i of sides) {
    for (const j of sides) box(ochre,i*.44,-7,j*.44,.096,22,.096);
    box(steel,i*.14,1,-.11,.025,6,.025);
  }
  for (let y=-2; y<4; y+=.17) box(ochre,0,y,-.11,.3,.019,.022);
  for (let j=0; j<22; j++) {
    const y = 3.93-j;
    const a = (j%2 ? -1 : 1)*.44;
    for (const i of sides) {
      box(oxide,0,y,i*.44,.92,.063,.08);
      box(oxide,i*.44,y,0,.08,.063,.92);
      strut(ochre,[-a,y,i*.44],[a,y-1,i*.44],.056);
      strut(ochre,[i*.44,y,a],[i*.44,y-1,-a],.056);
    }
    if (j%4===0) box(steel,0,y-.055,0,.77,.033,.79);
  }
  box(oxide,0,4,0,1.19,.19,1.18);
  box(steel,0,4.14,0,1.03,.13,1.03);
  box(ochre,0,4.27,0,1.3,.16,1.25);
  for (const i of sides) {
    box(ochre,0,5,i*.39,.7,1.38,.072);
    strut(oxide,[-.49,4.3,i*.49],[.47,5.7,i*.49],.08);
    strut(ochre,[.49,4.3,i*.49],[-.47,5.7,i*.49],.08);
  }
  // Cream cab, wraparound glass, sill, roof visor and mullions.
  box(steel,.68,4.47,.41,1.19,.09,.9);
  box(0xe7d9b9,.82,4.95,.51,.88,.94,.78);
  box(0x20323a,.9,5.04,.52,.84,.6,.8);
  box(0x586775,.85,5.21,.925,.66,.16,.013);
  box(0x43525c,1.328,5.24,.52,.018,.13,.69);
  box(0xfed997,1.334,4.84,.51,.03,.028,.3);
  box(steel,1.35,5.07,.69,.014,.58,.02);
  box(0xe9e5d2,.86,5.47,.52,1.08,.075,.9);
  box(oxide,.84,4.62,.91,.8,.038,.021);
  for (const x of [.66,1.26]) box(steel,x,5.06,.93,.028,.65,.024);
  for (const z of [.16,.9]) strut(0xe8dab4,[1.2,4.69,z],[1.35,5.46,z],.06);
  for (let i=0; i<4; ++i) box(steel,.48,4.61+i*.046,.91,.1,.016,.012);

  // Counter-jib with concrete slabs, winch housing and access catwalk.
  box(ochre,-2.32,deck,0,4.62,.21,.82);
  box(steel,-2.95,5.97,0,1.14,.34,.6);
  for (let j=0;j<5;j++) {
    const x=-4.39+j*.216;
    box(j%2?0x989082:0x827d75,x,5.37,0,.207,1.45,.74);
    box(steel,x,6.12,0,.046,.076,.09);
  }
  for (const side of sides) {
    const z=side*.433;
    for (let j=0; j<=7; j++) box(steel,-3.35+.42*j,6.012,z,.018,.47,.018);
    for (const y of [6.03,6.24]) box(steel,-1.88,y,z,2.98,.019,.019);
    box(0xe1d4ac,-1.42,deck,z,1.26,.15,.017);
    for (let j=0; j<5; j++) box(oxide,-1.95+.12*j,deck,z*1.04,.066,.114,.02);
  }
  // The triangular jib has a single upper chord and a pair of lower rails.
  const end = tip-.38;
  const bays = 22;
  box(gold,(.38+tip)/2,deck+.74,0,end,.05,.052);
  for (const side of sides) {
    const z=side*.31;
    box(ochre,(.38+tip)/2,deck,z,end,.089,.079);
    box(oxide,(.38+tip)/2,deck-.056,z,end,.035,.09);
    for (let j=0; j<bays; j++) {
      const x=.38+end*j/bays;
      const top:Point=[x+end*.5/bays,deck+.74,0];
      strut(ochre,[x,deck,z],top,.039);
      strut(ochre,[x+end/bays,deck,z],top,.039);
      if (side===1) box(oxide,x,deck,0,.044,.052,.68);
    }
  }
  // A-frame, stays, sheave supports and a slightly slack underside return cable.
  for (const side of sides) {
    const head:Point=[-.08,deck+3.85,side*.14];
    strut(ochre,[-.45,deck,side*.38],head,.088);
    strut(gold,[.45,deck,side*.38],head,.082);
    strut(wire,[-4.1,deck+.44,side*.32],head,.024);
    strut(wire,[14.9,deck+.73,side*.07],head,.022);
    strut(wire,[6.33,deck+.73,side*.07],head,.019);
    for (let i=0;i<6;i++) {
      const brace = (j:number):Point => [(.45-.05*j)*(j%2?1:-1),deck+j*.58,side*(.38-.036*j)];
      strut(ochre,brace(i),brace(i+1),.041);
    }
  }
  box(ochre,-.08,deck+3.85,0,.4,.23,.41);
  box(oxide,tip,deck,0,.22,.19,.78);
  strut(oxide,[tip,deck,0],[tip,deck+.74,0],.039);
  for (let i=0;i<24;i++) {
    const point=(u:number):Point => [.35+(tip-.35)*u,deck-.14-.36*Math.sin(Math.PI*u),-.28];
    strut(wire,point(i/24),point((i+1)/24),.016);
  }
  return finish();
}

function trolley() {
  const {box,finish}=frame();
  box(ochre,0,-.15,0,.61,.13,.86);
  for (const side of [-1,1]) box(steel,.21*side,-.074,0,.093,.16,.83);
  return finish();
}

function cables() {
  const {box,finish}=frame();
  for (const s of [-1,1]) box(wire,.09*s,-.5,0,.018,1,.018);
  return finish();
}

// Local origin at the underside of the timber pallet. Match the load footprint
// to the dimensions used in craneEvent, including the high-visibility end caps.
function pendant() {
  const {box,strut,finish}=frame();
  const plank = 0xc28346, zinc = 0x8d9399, yellow = 0xffb21b;
  const length = 2*loadHalfDepth, width = 2*loadHalfWidth;
  for (const i of [-1,0,1]) box(plank,0,.046,i*.48,length,.092,.085);
  for (let i=-4;i<=4;i++) box(plank,.21*i,.111,0,.2,.038,width);
  for (let layer=0;layer<3;layer++) for (const band of [-1,0,1]) {
    const y=.21+layer*.17, z=.31*band;
    box(steel,0,y,z,length-.03,.16,.04);
    for (const sign of [-1,1]) box(zinc,0,y+.064*sign,z,length-.03,.03,.297);
  }
  for (const sign of [-1,1]) {
    const x=sign*.6, z=sign*(loadHalfWidth-.014);
    box(yellow,0,.374,z,length,.462,.028);
    for(let i=-5;i<=5;i++) strut(0x151515,[.15*i-.1,.165,z],[.15*i+.1,.58,z],.068,.036);
    box(yellow,x,.012,0,.086,.024,width);
    box(yellow,x,.65,0,.086,.024,width);
    for(const side of [-1,1]) {
      box(yellow,x,.33,.57*side,.086,.66,.019);
      strut(0xc64915,[x,.636,.57*side],[0,1.58,0],.048);
    }
  }
  box(steel,0,rigHeight-.18,0,.32,.37,.2);
  for (const side of [-1,1]) {
    for (const dx of [-.097,.009]) {
      strut(gold,[dx-.043,1.74,side*.102],[dx+.102,2.03,side*.102],.058,.015);
    }
    strut(steel,[side*.14,1.7,0],[0,1.62,0],.078,.155);
  }
  box(oxide,0,1.57,0,.1,.13,.1);
  return finish();
}

// One tiny billboard batch for all clearance lights. These add no scene lights or shadow passes.
const beaconPositions:Point[]=[[-4.44,6.16,0],[-.08,deck+4.01,0],[tip,deck+.8,0]];
function beacons() {
  const xyz:number[]=[], corners:number[]=[], index:number[]=[];
  for(const p of beaconPositions) {
    const n = xyz.length / 3;
    for(let i=0;i<4;i++) xyz.push(...p);
    corners.push(-1,-1,1,-1,-1,1,1,1);
    index.push(n,n+1,n+2,n+1,n+3,n+2);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(corners,2));
  geo.setIndex(index);
  return geo;
}

function craneGeometry() {
  return {gantry:structure(), load:pendant(), lights:beacons(), wagon:trolley(), rope:cables()};
}

export default function TowerCrane({ hoists }: { hoists: React.RefObject<Hoists> }) {
  const geometry = useMemo(craneGeometry, []);
  useEffect(()=>()=>{Object.values(geometry).forEach(g=>g.dispose());},[geometry]);
  return <>
    <Hoist hoists={hoists} geometry={geometry} index={0} />
    <Hoist hoists={hoists} geometry={geometry} index={1} />
  </>;
}

function Hoist({ hoists, geometry, index }: {
  hoists: React.RefObject<Hoists>;
  geometry: ReturnType<typeof craneGeometry>;
  index: 0 | 1;
}) {
  const gantry = useRef<THREE.Mesh>(null);
  const moving = useRef<THREE.Group>(null);
  const rope = useRef<THREE.Mesh>(null);
  const load = useRef<THREE.Mesh>(null);
  const marker = useRef<THREE.MeshBasicMaterial>(null);
  const pulse = useMemo(()=>new THREE.Uniform(0),[]);
  const period = useDrivingEnvironment(s=>s.period);
  const tint = {day:"#fff5dd",dawn:"#d9ced5",dusk:"#d5bba2",night:"#92877f"}[period];
  useFrame(({camera})=>{
    const { elapsed: t, pose: { z, bottom, warning, zone } } = hoists.current[index];
    // Cut away the long beam when viewed from above so neither parking aisle is hidden.
    if (gantry.current) gantry.current.visible = camera.position.y < deck;
    pulse.value=(period === "day" ? .32 : 1)*(.38+.62*Math.pow(Math.max(0,Math.cos(t*2.6)),6));
    if (moving.current) moving.current.position.x=z-mastZ;
    if (load.current) load.current.position.y=bottom;
    if (rope.current) rope.current.scale.y=deck-.2-rigHeight-bottom;
    if (marker.current) {
      marker.current.color.set(zone ? 0xff2810 : 0xffab15);
      marker.current.opacity=warning ? .52+.26*Math.cos(t*10) : 0;
    }
  });
  return <group name={index ? "aisle-crane" : "tower-crane"} position={[hoistLanes[index],0,mastZ]} rotation-y={-Math.PI/2}>
    <mesh ref={gantry} geometry={geometry.gantry} layers={1<<SCENERY_LAYER}><meshBasicMaterial vertexColors color={tint} /></mesh>
    <group ref={moving}>
      <mesh geometry={geometry.wagon} position-y={deck} layers={1<<SCENERY_LAYER}><meshBasicMaterial vertexColors color={tint} /></mesh>
      <mesh geometry={geometry.rope} position-y={deck-.2} ref={rope} layers={1<<SCENERY_LAYER}><meshBasicMaterial vertexColors /></mesh>
      <mesh geometry={geometry.load} ref={load} castShadow><meshBasicMaterial vertexColors /></mesh>
      <mesh position-y={.009} rotation-x={-Math.PI/2}>
        <planeGeometry args={[2*loadHalfDepth,2*loadHalfWidth]} />
        <meshBasicMaterial ref={marker} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
    <mesh geometry={geometry.lights} layers={1<<SCENERY_LAYER}>
      <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending}
        uniforms={{pulse}} vertexShader={`
          varying vec2 coord;
          void main(){
            coord=uv;
            vec4 p=modelViewMatrix*vec4(position,1.);
            p.xy+=uv*.29;
            gl_Position=projectionMatrix*p;
          }`}
        fragmentShader={`
          varying vec2 coord;
          uniform float pulse;
          void main(){
            float r=length(coord);
            float gain=4.*(1.-smoothstep(.045,.16,r))+.8*pow(max(0.,1.-r),3.);
            gl_FragColor=vec4(vec3(1.,.034,.01)*gain*pulse,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`} />
    </mesh>
  </group>;
}
