import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Physics, RigidBody, CuboidCollider } from "@react-three/rapier";
import { useGLTF } from "@react-three/drei";
import { AnimationMixer, Box3, Vector3, LoopOnce } from "three";
import GameCar from "../src/components/GameCar.jsx";
import { getVehicleConfig } from "../src/config/vehicles.ts";
import { cloneVehicleScene, disposeVehicleScene } from "../src/components/vehicleScene.ts";

const vehicle = getVehicleConfig("xiaomi-yu7");
const initialPos = [0, 0, 0];
const noop = () => {};
const idle = { w: false, a: false, s: false, d: false };
function AssetChecks({ report }) {
  const { scene, animations } = useGLTF(vehicle.modelPath);
  useEffect(() => {
    const copy = cloneVehicleScene(scene);
    copy.updateMatrixWorld(true);
    const required = ["carParent","carbodyParent","car_center_point","cheyuandian",
      "zuoqianlunParent","youqianlunParent","zuoqianlun","youqianlun","zuohoulun","youhoulun"];
    report("Required control nodes", required.every(name => copy.getObjectByName(name)));
    const bounds = new Box3().setFromObject(copy);
    const size = bounds.getSize(new Vector3());
    report("Scale and ground contact", Math.abs(size.x-2.4)<0.002 && Math.abs(bounds.min.y-0.003)<0.002,
      {dimensions:size.toArray(),ground:bounds.min.y});
    const names = new Set();
    let maxTextureSize = 0;
    copy.traverse(node => {
      if (!node.isMesh) return;
      for (const material of Array.isArray(node.material)?node.material:[node.material]) {
        names.add(material.name);
        for (const key of ["map","normalMap","roughnessMap","metalnessMap","emissiveMap"]) {
          const image = material[key]?.image;
          if (image) maxTextureSize = Math.max(maxTextureSize,image.width||0,image.height||0);
        }
      }
    });
    report("Paint and lamp material hooks", ["Car_body","Car_window","dadeng","Car_backlight"].every(n=>names.has(n)));
    report("Texture budget", maxTextureSize<=1024,{maxTextureSize});
    const mixer = new AnimationMixer(copy);
    for (const side of ["zuoqianmen","youqianmen"]) {
      const clip = animations.find(a=>a.name===side+"动作");
      if (!clip) { report(side+" animation",false); continue; }
      const action = mixer.clipAction(clip);
      action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
      mixer.update(clip.duration);
      const hinge = copy.getObjectByName(side+"_hinge");
      report(side+" animation",Math.abs(hinge.rotation.y)>1,{angle:hinge.rotation.y});
      mixer.stopAllAction();
    }
    report("GLTF cache stays in closed pose", Math.abs(scene.getObjectByName("zuoqianmen_hinge").rotation.y)<0.001);
    disposeVehicleScene(copy);
  },[scene,animations,report]);
  return null;
}

function DrivingChecks({ report, done }) {
  const scene = useThree(s=>s.scene);
  const rb = useRef(null), speed = useRef(0), clock = useRef(0), phaseRef = useRef("ready");
  const start = useRef(null), roll = useRef(0), caliperRoll = useRef(0), collisionCount = useRef(0);
  const [phase,setPhase] = useState("ready");
  const onCollision = useCallback(()=>{collisionCount.current+=1;},[]);
  const onSpeed = useCallback(value=>{speed.current=value;},[]);
  const enter = name => {clock.current=0;phaseRef.current=name;setPhase(name);};
  useFrame((_,delta)=>{
    const current=phaseRef.current;
    if (current==="done" || !rb.current) return;
    const wheel=scene.getObjectByName("zuoqianlun");
    const caliper=scene.getObjectByName("zuoqianlunkaqian");
    if (!wheel || !caliper) return;
    if (current==="ready") {
      start.current=rb.current.translation();roll.current=wheel.rotation.z;caliperRoll.current=caliper.rotation.z;
      enter("straight");return;
    }
    clock.current+=Math.min(delta,1/30);
    if (current==="straight" && clock.current>1.2) {
      const pos=rb.current.translation();
      report("Drive forward",pos.x-start.current.x>0.2,{distance:pos.x-start.current.x});
      report("Wheels roll while calipers stay fixed",Math.abs(wheel.rotation.z-roll.current)>0.1 && Math.abs(caliper.rotation.z-caliperRoll.current)<0.001);
      enter("steer");
    } else if (current==="steer" && clock.current>0.8) {
      const yaw=rb.current.rotation().y,steer=scene.getObjectByName("zuoqianlunParent").rotation.y;
      report("Steering changes wheel and body direction",Math.abs(yaw)>0.01 && steer>0.2,{yaw,steer});
      enter("reverse");
    } else if (current==="reverse" && clock.current>2) {
      report("Reverse gear",speed.current<0,{wheelSpeed:speed.current});
      enter("collision-ready");
    } else if (current==="collision-ready") {
      enter("collision");
    } else if (current==="collision" && clock.current>2.5) {
      report("YU7 hull triggers obstacle collision",collisionCount.current>0,{collisions:collisionCount.current});
      enter("done");done();
    }
  });
  const collisionStage = ["collision-ready","collision","done"].includes(phase);
  const keys=phase==="straight" || phase==="collision" ? {...idle,w:true}
    : phase==="steer" ? {...idle,w:true,a:true}
    : phase==="reverse" ? {...idle,s:true} : idle;
  return <>
    <GameCar key={collisionStage?"collision":"drive"} currentModel="xiaomi-yu7"
      keyPressed={keys} health={100} onCollision={onCollision} setWheelSpeed={onSpeed}
      setChetoufangxiang={noop} carRBRef={rb} initialPos={initialPos}/>
    {/* Match ParkingLevel's heavy dynamic walls, which collide with the kinematic car. */}
    {collisionStage && <RigidBody type="dynamic" mass={5000} linearDamping={0.9} colliders={false} position={[2.4,0.4,0]} userData={{type:"test-obstacle"}}>
      <CuboidCollider args={[0.15,0.4,0.6]}/><mesh><boxGeometry args={[0.3,0.8,1.2]}/><meshStandardMaterial color="#ee7c63"/></mesh>
    </RigidBody>}
  </>;
}

function CheckPage() {
  const [results,setResults]=useState([]);
  const [finished,setFinished]=useState(false);
  const report=useCallback((name,pass,details)=>setResults(prev=>[
    ...prev.filter(r=>r.name!==name),{name,pass:Boolean(pass),details}
  ]),[]);
  const done=useCallback(()=>setFinished(true),[]);
  return <>
    <h1>YU7 integration check</h1>
    <p role="status">{finished ? (results.every(r=>r.pass)?"ALL CHECKS PASSED":"CHECK FAILED"):"Running production GameCar checks…"}</p>
    <div style={{height:360}}><Canvas camera={{position:[4,3,5],fov:42}}>
      <ambientLight intensity={2}/><directionalLight position={[3,5,2]} intensity={3}/>
      <Suspense fallback={null}><AssetChecks report={report}/><Physics gravity={[0,0,0]}>
        <DrivingChecks report={report} done={done}/>
      </Physics></Suspense>
      <gridHelper args={[12,24]}/>
    </Canvas></div>
    <pre>{JSON.stringify(results,null,2)}</pre>
  </>;
}
const root = createRoot(document.getElementById("root"));
root.render(<CheckPage/>);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
