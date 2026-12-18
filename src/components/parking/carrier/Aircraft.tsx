import { useFrame } from "@react-three/fiber";
import type { DeckFlight } from "../../../config/drivingChallenges";
import { jetRows, jetOffset } from "../../../config/carrierLayout";
import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import JetFlame from "./JetFlame";

// Local coordinates before the deck's common scenery scale. All models face +Z.
type Pose = readonly [x: number, z: number, yaw: number];
const sceneryScale = 1.52;
const slate: Pose[] = [], pearl: Pose[] = [];
jetRows.forEach((z,i) => {
  for (const side of [-1,1]) {
    const batch = (i%2 === 0) === (side > 0) ? slate : pearl;
    batch.push([side*jetOffset/sceneryScale, z/sceneryScale, -side*Math.PI/2]);
  }
});
const helipad: Pose = [13/sceneryScale, 18/sceneryScale, -1.23];
const helicopterScale = .34;
const MAIN_ROTOR_SPEED = 18.5; // rad/s
const TAIL_ROTOR_SPEED = 46;

// Project thin painted bands, panel breaks and a contrasting fin tip in local
// space. Both batches share a single material and compiled program.
function paint(){
  const mat=new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,metalness:.23,roughness:.54,
  });
  mat.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 localPos;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nlocalPos=position;");
    shader.fragmentShader="varying vec3 localPos;\n"+shader.fragmentShader
      .replace("#include <color_fragment>",`
        #include <color_fragment>
        vec3 p=localPos;
        float glass = step(.85,p.y)*step(.4,p.z)*step(diffuseColor.r*1.45,diffuseColor.b);
        float side=abs(p.x);
        float tip=smoothstep(1.34,1.36,p.y)*step(p.z,-1.02);
        float stripe=smoothstep(1.43,1.45,side)*(1.-smoothstep(1.52,1.54,side));
        float white=step(.97,side)*step(side,1.42)*step(abs(p.z+.68),.023);
        vec2 seam=abs(fract(p.xz*vec2(2.4,2.95)+.5)-.5);
        float groove=1.-smoothstep(.002,.019,min(seam.x,seam.y));
        float panel=step(.23,side)*(.16*groove+.024*sin(54.*p.z));
        diffuseColor.rgb *= 1.-panel;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.085,.128,.18),max(tip,stripe));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.9,.55,.135),
          max(white,tip*step(1.53,p.y)*step(p.y,1.6)));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.016,.046,.064),glass);
      `).replace("#include <metalnessmap_fragment>",`
        #include <metalnessmap_fragment>
        roughnessFactor=mix(.54,.139,glass);
        metalnessFactor=mix(.23,.51,glass);
      `);
  };
  return mat;
}

function parked(mesh: THREE.Mesh, placements: Pose[], material=mesh.material) {
  const batch = new THREE.InstancedMesh(mesh.geometry, material, placements.length);
  placements.forEach(([x,z,yaw],i) => {
    batch.setMatrixAt(i, new THREE.Matrix4().makeRotationY(yaw).setPosition(x,0,z));
    batch.setColorAt(i, new THREE.Color().setScalar(i % 2 ? .77 : 1));
  });
  batch.castShadow = batch.receiveShadow = true;
  return batch;
}

// Soft ambient occlusion under the fuselages and wheel contacts, in a single draw.
function contactPatches() {
  const points: number[] = [], colors: number[] = [], indices: number[] = [];
  function place([x,z,yaw]: Pose, helicopter: boolean) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    function patch(dx:number,dz:number,w:number,d:number,opacity:number) {
      const start = points.length / 3;
      function vertex(u:number,v:number,a:number) {
        points.push(x + u*c + v*s, .006, z - u*s + v*c);
        colors.push(.003,.005,.008,a);
      }
      vertex(dx,dz,opacity);
      for(let i=0;i<20;i++) {
        const theta = Math.PI*i/10;
        vertex(dx+w*Math.sin(theta),dz+d*Math.cos(theta),0);
        indices.push(start,start+1+i,start+1+(i+1)%20);
      }
    }
    if (helicopter) {
      patch(0,.11,.8,1.25,.7);
      patch(0,-1.12,.31,1.37,.25);
      for (const sign of [-1,1]) patch(sign*.506,.192,.135,.79,.91);
    } else {
      patch(0,-.17,1.28,2.77,.77);
      patch(0,-.59,2.05,1.28,.48);
      for (const sign of [-1,1]) patch(sign*.5,-.69,.29,.34,.85);
      patch(0,1.12,.28,.3,.87);
    }
  }
  [...slate,...pearl].forEach(p=>place(p,false));
  place(helipad,true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,4));
  g.setIndex(indices);
  return g;
}

export default function Aircraft({flight}: {flight: React.RefObject<DeckFlight>}) {
  const passing = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const step = Math.min(delta, .05);
    rotors.main?.rotateZ(step * MAIN_ROTOR_SPEED);
    rotors.tail?.rotateX(step * TAIL_ROTOR_SPEED);
    const mesh = passing.current;
    if (!mesh) return;
    const { x, y, z, pitch, phase } = flight.current;
    mesh.visible = (phase === "passing" || phase === "clear") && z > -200;
    if (!mesh.visible) return;
    mesh.position.set(x/sceneryScale, y/sceneryScale, z/sceneryScale);
    mesh.rotation.set(-pitch, Math.PI, 0, "YXZ");
  });
  const [jet, helicopter] = useGLTF(["./models/carrier/flightline.glb","./models/carrier/zhishengji.glb"]);
  const material=useMemo(paint,[]);
  const jets = useMemo(()=>parked(jet.nodes.Slate as THREE.Mesh,slate,material),[jet,material]);
  const second = useMemo(()=>parked(jet.nodes.Pearl as THREE.Mesh,pearl,material),[jet,material]);
  // Retain the transforms of the separate glass and rotor nodes. Geometry and
  // materials belong to the GLTF loader cache and are shared by the clone.
  const aircraft = useMemo(()=>{
    const model=helicopter.scene.clone();
    model.traverse(child=>{
      if (child instanceof THREE.Mesh) child.castShadow=child.receiveShadow=true;
    });
    model.scale.setScalar(helicopterScale);
    model.updateMatrixWorld(true);
    const bottom=new THREE.Box3().setFromObject(model,true).min.y;
    model.position.set(helipad[0],-bottom,helipad[1]);
    model.rotation.y=helipad[2];
    return model;
  },[helicopter]);
  const rotors = useMemo(()=>{
    const found: THREE.Object3D[] = [];
    aircraft.traverse(child=>{
      if (child.name.includes("Top_rotor") || child.name.includes("Tail_Rotor")) found.push(child);
    });
    return {
      main: found.find(child=>child.name.includes("Top_rotor")) ?? null,
      tail: found.find(child=>child.name.includes("Tail_Rotor")) ?? null,
    };
  },[aircraft]);
  const patches = useMemo(contactPatches,[]);
  useEffect(()=>()=>{ jets.dispose(); second.dispose(); material.dispose(); patches.dispose(); },[jets,second,material,patches]);
  return <group name="parked-aircraft" scale={sceneryScale}>
    <group ref={passing}>
      <mesh geometry={(jet.nodes.Slate as THREE.Mesh).geometry} material={material} castShadow receiveShadow />
      <JetFlame flight={flight} scale={sceneryScale} />
    </group>
    <primitive object={jets} />
    <primitive object={second} />
    <primitive object={aircraft} />
    <mesh geometry={patches} renderOrder={1}>
      <meshBasicMaterial transparent depthWrite={false} vertexColors />
    </mesh>
  </group>;
}
