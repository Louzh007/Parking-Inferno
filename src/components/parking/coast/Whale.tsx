import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import {
  breachPose, LANDING, NOSE_ENTRY, NOSE_X, SEA_HEIGHT, SPLASH_X,
  TAIL_ENTRY, TAIL_X, TAKEOFF, WAKE_X, WHALE_X, WHALE_Z,
} from "../../../config/coastBreach";
import { soundEvent } from "../../../audio/events";
import { SCENERY_LAYER } from "../sceneLayers";

// All spray shares a single GPU batch. Fine droplets fly ahead of the
// slower mist; the broad splash follows the flank down the length of the body.
function spray() {
  let seed = 769;
  const rand = () => (seed = seed*16807%2147483647) / 2147483647;
  const velocities: number[] = [], launches: number[] = [];
  function burst(x: number, start: number, count: number, width: number, spread: number, height: number, duration = .39) {
    for (let i=0; i<count; i++) {
      const angle = rand()*Math.PI*2, speed = spread*Math.sqrt(rand());
      const offset = (rand() + rand() - 1)*width;
      const size = rand()**3;
      velocities.push(Math.cos(angle)*speed, height*(.32+.68*rand())*(1-.25*size), Math.sin(angle)*speed);
      launches.push(x+offset, start + rand()*duration, size);
    }
  }
  burst(WAKE_X, .06, 350, .22, 1.15, 5.2);
  burst(WAKE_X, TAKEOFF, 740, 1.45, 2.8, 5.6);
  burst(WAKE_X, TAKEOFF+.68, 380, 1, 1.95, 4.3);
  // The far pectoral grazes the water, then a narrow sheet at the snout
  // spreads back to the shoulders. The last small burst follows the flukes.
  burst(.85, 2.65, 130, .48, 1.48, 2.15, .22);
  burst(NOSE_X, NOSE_ENTRY, 510, .82, 3.3, 4.1, .17);
  burst(SPLASH_X+.95, LANDING, 950, 1.92, 4.28, 6.85, .26);
  burst(SPLASH_X-.93, LANDING+.11, 870, 1.78, 4.12, 6.4, .31);
  burst(TAIL_X, TAIL_ENTRY, 390, 1.12, 3.4, 4.68, .2);
  // Water draining off the belly. The drops inherit part of the forward
  // speed, then fall behind the rotating body instead of floating around it.
  for (let i=0; i<720; i++) {
    const time = 1.63 + rand()*.98;
    const {x, y, pitch} = breachPose(time);
    const offset = (rand()-.5)*4.6;
    const h = y + Math.sin(pitch)*offset - .48 - .55*rand();
    if (h <= 0) continue;
    velocities.push(1.15+rand()*2, -1.8*rand(), rand()*2-1);
    launches.push(x+offset*Math.cos(pitch), time, -h);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(velocities,3));
  geometry.setAttribute("launch", new THREE.Float32BufferAttribute(launches,3));
  return geometry;
}

export default function Whale({ celebrating, elapsed, whaleX }: {
  celebrating: boolean;
  elapsed: { value: number };
  whaleX: { value: number };
}) {
  const { scene, animations } = useGLTF("./models/coast/blue-whale.glb");
  const { whale, mixer, clip, back, tail, flukes } = useMemo(() => {
    const whale = clone(scene);
    whale.traverse(o => o.layers.set(SCENERY_LAYER));
    // These three controls in WhaleAnim03 bend only about local X. Keep
    // the source swimming action for the chest, head and pectoral fins.
    const back = whale.getObjectByName("locator4")!;
    const tail = whale.getObjectByName("locator5")!;
    const flukes = whale.getObjectByName("locator6")!;
    return { whale, mixer: new THREE.AnimationMixer(whale), clip: animations[0], back, tail, flukes };
  }, [scene, animations]);
  useLayoutEffect(() => {
    mixer.clipAction(clip).play();
    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(whale);
      whale.traverse(o => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); });
    };
  }, [whale,mixer,clip]);
  const body = useRef<THREE.Group>(null);
  const mist = useRef<THREE.Points>(null);
  const night = useDrivingEnvironment(s => s.period === "night");
  const droplets = useMemo(spray, []);
  const uniforms = useMemo(() => ({ elapsed, gain: {value: night ? .27 : 1} }), [elapsed,night]);
  useEffect(() => () => droplets.dispose(), [droplets]);
  const start = useRef<number | null>(null);
  useLayoutEffect(() => { start.current = null; }, [celebrating]);
  useFrame(({clock}) => {
    if (!body.current || !mist.current) return;
    start.current ??= clock.elapsedTime;
    const age = clock.elapsedTime - start.current;
    const t = celebrating ? age : (age+15)%18-2;
    if (celebrating) {
      if (elapsed.value < TAKEOFF && t >= TAKEOFF) soundEvent({ type: "scene", cue: "breach" });
      if (elapsed.value < LANDING && t >= LANDING) soundEvent({ type: "scene", cue: "splash" });
    }
    elapsed.value = t;
    mist.current.visible = t > 0 && t < 5.45;
    body.current.visible = t > .8 && t < 4;
    if (!body.current.visible) return;
    const pose = breachPose(t);
    mixer.setTime(pose.stroke * (clip.duration - .001));
    // Absolute angles keep playback identical on retries and at any frame rate.
    back.rotation.set(pose.back - Math.PI/2, 0, 0);
    tail.rotation.set(pose.tail, 0, 0);
    flukes.rotation.set(pose.flukes, 0, 0);
    whaleX.value = pose.x;
    body.current.position.set(pose.x, pose.y, 0);
    body.current.rotation.set(pose.roll, -.12, pose.pitch, "YZX");
  });
  return <group position={[WHALE_X, SEA_HEIGHT, WHALE_Z]}>
    <group ref={body} visible={false}>
      <group rotation-y={Math.PI/2} scale={160}>
        <primitive object={whale} position={[0,-.003,0]} />
      </group>
    </group>
    <points ref={mist} geometry={droplets} frustumCulled={false}>
      <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
        vertexShader={`
          attribute vec3 launch;
          uniform float elapsed;
          varying float alpha;
          void main() {
            float age = elapsed-launch.y;
            float size = max(0.,launch.z);
            vec3 p = vec3(launch.x,max(0.,-launch.z)-3.45*age*age,0.) + position*age;
            vec4 view = modelViewMatrix*vec4(p,1.);
            gl_Position = projectionMatrix*view;
            gl_PointSize = (69.+720.*size)*projectionMatrix[1][1]*.36/max(1.,-view.z);
            alpha = smoothstep(0.,.09,age)*smoothstep(.0,.1,p.y)*(1.-smoothstep(.45,1.82,age))*(.86-.71*size);
          }
        `}
        fragmentShader={`
          uniform float gain;
          varying float alpha;
          void main() {
            float mask = 1.-smoothstep(.02,.5,length(gl_PointCoord-.5));
            gl_FragColor = vec4(vec3(.84,.95,1.)*gain,mask*alpha);
            #include <colorspace_fragment>
          }
        `} />
    </points>
  </group>;
}
