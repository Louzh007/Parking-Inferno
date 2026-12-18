import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { gateLamps } from "../../../config/northernLots";
import { outdoorLampsOn, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { applyParkingAsphaltUVs, getParkingAsphaltMaterial, updateParkingRain } from "../parkingAsphalt";
import Landscape from "./Landscape";
import Lodges from "./Lodges";
import Rails from "./Rails";

function frozenLot(){
  const base=getParkingAsphaltMaterial();
  const material=base.clone();
  material.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 p=vParkingWorldXZ;
      float edge=max(abs(p.x),abs(p.y));
      float frost=parkingWeather.r*.42+parkingShoreNoise*.34+parkingNoise2(p*.8)*.24;
      float bank=smoothstep(8.7,11.3,edge);
      // Glossy blue ice at the entrance gives way to grippier packed snow.
      float sheet=smoothstep(2.,4.4,p.y+.6*(frost-.5))*(1.-bank);
      vec2 bend=abs(p)-vec2(3.6,2.92);
      float curve=length(max(bend,0.))+min(max(bend.x,bend.y),0.);
      float path=abs(curve-2.85);
      float track=1.-smoothstep(.075,.14,abs(path-.41)+chip.x*.033);
      float trail=1.-smoothstep(.04,.115,abs(abs(p.x-3.19-.09*sin(p.y*1.3))-.44));
      track=max(track,trail*smoothstep(-1.9,2.,p.y)*(1.-smoothstep(5.6,7.,p.y)));
      float snow=smoothstep(.455,.78,frost+.56*bank-.23*sheet-.19*(1.-smoothstep(.3,1.3,path))-.31*track);
      vec3 ice=mix(diffuseColor.rgb*vec3(.91,1.07,1.33),vec3(.38,.46,.56),frost*.32);
      ice=mix(ice,vec3(.13,.225,.33)*(.64+.66*frost),sheet*.68);
      diffuseColor.rgb=mix(ice*(1.-track*.41),vec3(.83,.9,.99)*(.65+.46*frost),snow);
    `).replace("#include <metalnessmap_fragment>",`
      #include <metalnessmap_fragment>
      roughnessFactor=mix(.38+.17*parkingShoreNoise-.24*sheet,.92,snow);
    `);
  };
  material.customProgramCacheKey=()=>"iceland-snow";
  const geometry=applyParkingAsphaltUVs(new THREE.PlaneGeometry(23.1,23.1).rotateX(-Math.PI/2));
  return {geometry,material};
}

export default function Iceland(){
  const weather=useDrivingEnvironment();
  const {period,rain}=weather;
  const ground=useMemo(frozenLot,[]);
  useFrame(({clock})=>updateParkingRain(rain,clock.elapsedTime),-1);
  useEffect(()=>()=>{ground.geometry.dispose();ground.material.dispose();},[ground]);
  const glow={night:1,day:.015,dusk:.82,dawn:.43}[period];
  return <group name="iceland">
    <mesh {...ground} receiveShadow />
    <Landscape /><Lodges /><Rails />
    {outdoorLampsOn(weather) && <>
      {gateLamps.map(([x,z])=><pointLight key={x} position={[x,2.05,z]} color="#ffca87" intensity={glow*38} distance={7.6}/>)}
      <pointLight position={[-3,2.56,-10.85]} color="#ffca92" intensity={glow*49} distance={9}/>
    </>}
  </group>;
}
