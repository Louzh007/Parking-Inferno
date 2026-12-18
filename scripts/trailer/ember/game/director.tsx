import {Suspense,useRef,useEffect,useMemo} from 'react'
import {createRoot} from 'react-dom/client'
import {Canvas,useFrame,useThree} from '@react-three/fiber'
import {Physics} from '@react-three/rapier'
import {PerspectiveCamera,Group} from 'three'
import {Lights} from '../../../../src/components/Lights'
import GameCar from '../../../../src/components/GameCar'
import ParkingLevel from '../../../../src/components/ParkingLevel'
import DrivingAtmosphere from '../../../../src/components/parking/DrivingAtmosphere'
import {VehicleContact} from '../../../../src/components/parking/VehicleContact'
import {GAME_LEVELS} from '../../../../src/config/gameLevels'
import {getVehicleConfig} from '../../../../src/config/vehicles'
import {useDrivingEnvironment} from '../../../../src/config/drivingEnvironment'
import {flightEvent} from '../../../../src/config/drivingChallenges'
import {createHoists,advanceHoist} from '../../../../src/config/roofLayout'
import {prepareAsphalt} from '../../../../src/components/parking/parkingAsphalt'
import {shot} from './shots'
import type {createVehicleLights} from '../../../../src/components/vehicleLights'

declare global {
  interface Window {
    frame?: (time: number, encode?: boolean) => string | undefined
    lamps?: ReturnType<typeof createVehicleLights>
  }
}

const levelNo=Number(new URLSearchParams(location.search).get('level')||2)
const level=GAME_LEVELS[levelNo-1]
const {modelId,paintId}=level.initialVehicle!
const vehicle=getVehicleConfig(modelId)
const periods=['night','day','dusk','night','night','night','dawn'] as const
useDrivingEnvironment.setState({period:periods[levelNo-1],rain:levelNo===1})
prepareAsphalt()
const idle=()=>{}
const origin:[number,number,number]=[0,0,0]
let time=0
function Stage(){
 const rb=useRef(null),car=useRef<Group>(null),dummy=useRef(null),speed=useRef(0)
 const clock=useRef(0),flight=useRef(flightEvent(null)),hoists=useRef(useMemo(createHoists,[]))
 const {advance,gl}=useThree()
 useEffect(()=>{
   window.frame=(t:number,encode=true)=>{
     time=t
     advance(t-[9,13.5,16,12,28,22,0][levelNo-1],false)
     if(encode)return gl.domElement.toDataURL('image/jpeg',.967).split(',')[1]
   }
   return ()=>{delete window.frame}
 },[gl,advance])
 useFrame(state=>{
   const obj=car.current
   if(!obj)return
   const camera=state.camera as PerspectiveCamera
   const s=shot(time,levelNo)
   clock.current=s.event??time
   flight.current=flightEvent(s.flight??null)
   for(const h of hoists.current)advanceHoist(h,clock.current,()=>false)
   obj.position.set(s.x,s.y??0,s.z)
   obj.rotation.set(0,s.yaw,s.pitch??0,'YXZ')
   for(const side of ['zuo','you']){
     const pivot=obj.getObjectByName(side+'qianlunParent')
     if(pivot)pivot.rotation.y=s.steer??0
     for(const end of ['qian','hou']){
       const w=obj.getObjectByName(side+end+'lun')
       if(w)w.rotation.z=-s.distance/vehicle.wheelRadius
     }
   }
   window.lamps?.update({w:!!s.stop,s:!!s.stop,a:false,d:false,space:false},s.reverse?-.1:0,levelNo!==2,1/24)
   camera.position.set(...s.eye)
   camera.lookAt(...s.target)
   camera.rotateZ(s.roll??0)
   camera.fov=s.fov
   camera.updateProjectionMatrix()
   gl.toneMappingExposure=[2.26,1,1.06,1.14,1.62,1.38,1.0][levelNo-1]
 },-2)
 return <>
 <Lights isGameMode theme={level.theme}/>
 {levelNo===1&&<>
 <pointLight color="#ff1648" distance={12} intensity={64} position={[-5,2.5,-2]}/>
 <pointLight color="#0097ff" distance={13} intensity={86} position={[-7.5,2.2,-8]}/>
 <pointLight color="#24dfff" distance={12} intensity={51} position={[2.5,1.8,-3.6]}/>
 <pointLight color="#fd1063" distance={10} intensity={47} position={[4.8,2,-8.9]}/>
 </>}
 <VehicleContact carRef={car} vehicle={vehicle}/>
 <DrivingAtmosphere flight={flight} hoists={hoists} clock={clock} celebrating level={level} carRef={car}/>
 <Physics paused>
 <GameCar cameraMode={levelNo===4?"cockpit":"orbit"} currentModel={modelId} paintId={paintId} frozen health={100} carRBRef={rb} carVisualRef={car}
  initialPos={origin} initialRotY={0} setWheelSpeed={idle} onCollision={idle}/>
 <ParkingLevel currentModel={modelId} carRigidBodyRef={dummy} wheelSpeedRef={speed}
  levelIndex={levelNo-1} targetOnly onExitGame={idle} onParked={idle} onInitTarget={idle} onCollectBonusStar={idle}/>
 </Physics></>
}
createRoot(document.getElementById('root')!).render(<Canvas frameloop="never" shadows dpr={1}
 gl={{antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'}}
 camera={{near:.018,far:460,position:[0,2,6]}}><Suspense fallback={null}><Stage/></Suspense></Canvas>)
