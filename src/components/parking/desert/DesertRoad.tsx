import { Crosswind } from "./Crosswind";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { DETAIL_LAYER, SCENERY_LAYER } from "../sceneLayers";
import { getParkingAsphaltMaterial, getParkingPaintMaterial } from "../parkingAsphalt";
import RoadsideDiner from "./RoadsideDiner";
import DesertFlora from "./DesertFlora";
import Mesas from "./Mesas";

function roadsideGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  function add(g: THREE.BufferGeometry, color: string) {
    const rgb = new THREE.Color(color);
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) rgb.toArray(c, i);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    parts.push(g);
  }
  function beam(a: THREE.Vector3, b: THREE.Vector3, r: number, color: string) {
    const mid = a.clone().lerp(b, .5);
    const dir = b.clone().sub(a);
    add(new THREE.CylinderGeometry(r,r,dir.length(),6)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()))
      .translate(mid.x,mid.y,mid.z), color);
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x,y,z);
  // 公路沿线的输电杆和下垂电线，共用一批几何和顶点色。
  const wood = "#704133", iron = "#473330";
  for (let i = -5; i <= 5; i++) {
    const x = i * 12 + 2, z = -18.4;
    add(new THREE.CylinderGeometry(.055, .086, 5, 9).translate(x,2.48,z), wood);
    add(new THREE.BoxGeometry(.08,.095,1.64).translate(x,4.7,z), wood);
    for (const offset of [-.68,0,.68]) {
      const y = offset ? 4.82 : 5.04;
      add(new THREE.CylinderGeometry(.05,.04,.15,7).translate(x,y,z+offset),"#424e4c");
      if (i === 5) continue;
      const at = (t: number) => v(x+12*t, y-2.1*t*(1-t), z+offset);
      for (let j=0;j<10;j++) beam(at(j/10),at((j+1)/10),.011,iron);
    }
  }
  // 锈钢水塔的罐身、檐口、四脚支撑和交叉拉杆。
  const tx = .65, tz = -25;
  const ring = (r: number, y: number, h: number, tint: string) =>
    add(new THREE.CylinderGeometry(r,r,h,24).translate(tx,y,tz),tint);
  ring(1.31,4.65,2.25,"#9a5943");
  for (let i=0;i<=4;i++) ring(1.342,3.56+i*.55,.056,iron);
  ring(1.48,3.47,.12,iron);
  add(new THREE.ConeGeometry(1.5,.66,24).translate(tx,6.1,tz), "#6d5144");
  for (let i=0;i<4;i++) {
    const corner = (j: number,y: number) => v(tx+([1,1,-1,-1][j%4])*(1.24-y*.09),y,tz+([1,-1,-1,1][j%4])*(1.24-y*.09));
    beam(corner(i,0),corner(i,3.5),.087,iron);
    for (const y of [0,1.73]) {
      beam(corner(i,y),corner(i+1,y+1.73),.027,iron);
      beam(corner(i+1,y),corner(i,y+1.73),.027,iron);
    }
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach(g => g.dispose());
  return merged;
}

function paint() {
  const pieces: THREE.BufferGeometry[] = [];
  function stripe(x: number,z: number,w: number,d: number,angle=0) {
    pieces.push(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2).rotateY(angle).translate(x,.002,z));
  }
  for (const z of [-6,5.42]) {
    for (let i=-4;i<=4;i++) stripe(i*2,z,1.05,.055);
  }
  for (const x of [-7.02, 7.02]) {
    for (const side of [-1,1]) stripe(x+side*.485,0,.055,1.45);
    for (let i=0;i<3;i++) stripe(x,-.46+i*.455,1.067,.056,.48);
  }
  for (const offset of [-.07,.07]) stripe(0,-21+offset,150,.052);
  const combined = mergeGeometries(pieces)!;
  pieces.forEach(g => g.dispose());
  return combined;
}

// 砂地沿用沥青的骨料和法线，近处额外混入风蚀色斑。
function ground() {
  const sand = new THREE.PlaneGeometry(224,224,72,72).rotateX(-Math.PI/2);
  const { position, uv } = sand.attributes;
  const colors = new Float32Array(position.count * 3);
  for (let i=0; i<position.count; i++) {
    const x=position.getX(i), z=position.getZ(i);
    const height = Math.sin(x*.42+z*.48)*Math.sin(z*.23) + .32*Math.sin(x*1.7+z*.26);
    const shoulder = THREE.MathUtils.smoothstep(Math.max(Math.abs(x),Math.abs(z)), 40, 58);
    position.setY(i,-.025+shoulder*(height*.48-.36)*THREE.MathUtils.smoothstep(Math.abs(z+21),2,6));
    uv.setXY(i,x/4,z/4);
    const n = 1 + height*.21 + .12*Math.sin(x*7.71-z*3.4);
    colors.set([n*6.2,n*2.9,n*1.3],i*3);
  }
  sand.setAttribute("color",new THREE.BufferAttribute(colors,3));
  sand.computeVertexNormals();
  return sand;
}

function Dust({ carRef }: { carRef: RefObject<THREE.Group | null> }) {
  const cloud = useRef<THREE.Points>(null);
  const positions = useMemo(() => new Float32Array(3*48).fill(-5), []);
  const ages = useMemo(() => new Float32Array(48).fill(2), []);
  const last = useRef(new THREE.Vector3());
  const car = useMemo(() => new THREE.Vector3(), []);
  const next = useRef(0);
  const wheel = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    if (!cloud.current || !carRef.current) return;
    carRef.current.getWorldPosition(car);
    const travel = car.distanceTo(last.current);
    if (travel > .085) {
      if (travel < 1 && Math.max(Math.abs(car.x),Math.abs(car.z)) > 7.6) {
        for (const sign of [-1,1]) {
          const i=next.current++ % ages.length;
          wheel.set(-.72,.07,sign*.41);
          carRef.current.localToWorld(wheel).toArray(positions, i*3);
          ages[i]=0;
        }
      }
      last.current.copy(car);
    }
    let active=false;
    for (let i=0;i<ages.length;i++) {
      if (ages[i]>1) continue;
      active=true;
      ages[i]+=dt;
      positions[i*3]+=dt*.48;
      positions[i*3+1]+=dt*(.15+.03*(i%7));
      if (ages[i]>1) positions[i*3+1]=-5;
    }
    cloud.current.visible=active;
    if (active) cloud.current.geometry.attributes.position.needsUpdate=true;
  });
  return <points ref={cloud} frustumCulled={false} layers-mask={1 << DETAIL_LAYER}>
    <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions,3]} /></bufferGeometry>
    <shaderMaterial transparent depthWrite={false}
      vertexShader={`void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(365.*position.y/max(.1,-p.z),1.,100.);
      }`}
      fragmentShader={`void main(){
        float strength=1.-smoothstep(.0,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.76,.42,.19,.13*strength);
      }`} />
  </points>;
}

export default function DesertRoad({ carRef, clock }: { clock: RefObject<number>; carRef: RefObject<THREE.Group | null> }) {
  const scenery = useRef<THREE.Group>(null);
  const detail = useRef<THREE.Group>(null);
  const rain = useDrivingEnvironment(state => state.rain);
  const night = useDrivingEnvironment(state => state.period === "night");
  const { sand, poles, stripes } = useMemo(() => ({ sand: ground(), poles: roadsideGeometry(), stripes: paint() }), []);
  const aggregate = getParkingAsphaltMaterial();
  const ochre = useMemo(() => {
    const source = getParkingPaintMaterial("road-center");
    const m = source.clone();
    m.onBeforeCompile = source.onBeforeCompile;
    m.customProgramCacheKey = source.customProgramCacheKey;
    m.color.set("#e3ac50");
    return m;
  }, []);
  useEffect(() => () => {
    [sand,poles,stripes,ochre].forEach(resource => resource.dispose());
  }, [sand,poles,stripes,ochre]);
  useLayoutEffect(() => {
    scenery.current?.traverse(o => o.layers.set(SCENERY_LAYER));
    detail.current?.traverse(o => o.layers.set(DETAIL_LAYER));
  }, []);
  return <group name="desert-road">
    <mesh geometry={stripes} material={ochre} receiveShadow />
    <mesh geometry={sand} renderOrder={2} receiveShadow>
      <meshStandardMaterial vertexColors map={aggregate.map} normalMap={aggregate.normalMap}
        normalScale={[.34,.34]} color={rain ? "#b4a398" : "#ffffff"} roughness={.94} />
    </mesh>
    <group position={[5.375,0,-1.125]}>
      <mesh position-y={1.64} castShadow>
        <cylinderGeometry args={[.047,.066,3.28,9]} />
        <meshStandardMaterial color="#594330" />
      </mesh>
      <mesh position={[-.28,3.2,0]} castShadow>
        <boxGeometry args={[.66,.066,.074]} />
        <meshStandardMaterial color="#483930" />
      </mesh>
      <mesh position={[-.56,3.11,0]}>
        <cylinderGeometry args={[.08,.213,.128,10]} />
        <meshStandardMaterial color="#5d4b42" />
      </mesh>
      <mesh position={[-.56,3.035,0]}>
        <sphereGeometry args={[.117,10,6]} />
        <meshBasicMaterial color={night ? [22,10,3] : [1.5,1.1,.6]} />
      </mesh>
      {night && <pointLight position={[-.56,2.92,0]} color="#ffc380" intensity={34} distance={7} />}
    </group>
    <group ref={scenery}>
      <Mesas />
      <group position={[-4.65,0,-15.75]}><RoadsideDiner /></group>
      <mesh rotation-x={-Math.PI/2} position={[-3,-.004,-15.25]}>
        <planeGeometry args={[16,7.5]} />
        <meshStandardMaterial color="#705447" roughness={.91} />
      </mesh>
      <mesh rotation-x={-Math.PI/2} position={[0,-.008,-21]}>
        <planeGeometry args={[154,3.8]} />
        <meshStandardMaterial color="#514744" roughness={.91} />
      </mesh>
    </group>
    <group ref={detail}>
      <DesertFlora />
      <mesh geometry={poles} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={.85} /></mesh>
    </group>
    <Crosswind clock={clock} />
    {!rain && !night && <Dust carRef={carRef} />}
  </group>;
}
