import { getLighting, useDrivingEnvironment } from "../config/drivingEnvironment";
import { memo } from "react";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { LevelTheme } from "../config/gameLevels";

interface LightsProps {
  theme?: LevelTheme;
}

const lookAtOrigin = (self: THREE.Object3D) => {
  self.lookAt(0, 0, 0);
};

export const Lights = memo(function Lights({ theme }: LightsProps) {
  const weather = useDrivingEnvironment();
  const light = getLighting(weather, theme);
  return (
    <>
      {/* 单一持久化 Environment，避免切换关卡时重建 HDR 纹理或 HalfFloat FBO */}
      <Environment
        files="./image/zwartkops_straight_afternoon_1k.hdr"
        background={false}
        backgroundIntensity={0}
        environmentIntensity={light.environment}
        resolution={512}
        frames={2}
      >
        <group>
          {/* 反射探针用本关的地面和天空覆盖赛道 HDR，沿用现有的静态立方体采样。 */}
          {(theme === "desert" || theme === "coast" || theme === "carrier") && <mesh>
            <sphereGeometry args={[65, 32, 16]} />
            <shaderMaterial side={THREE.BackSide} uniforms={{
              zenith: { value: new THREE.Color(light.sky) },
              horizon: { value: new THREE.Color(light.horizon) },
              offshore: { value: theme === "carrier" },
              coast: { value: theme === "coast" },
              ground: { value: new THREE.Color(theme === "coast" ? "#555562" : "#8f4c2b").multiplyScalar(light.power * .47) },
            }} vertexShader={`
              varying vec3 ray;
              void main(){ ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }
            `} fragmentShader={`
              varying vec3 ray;
              uniform vec3 zenith, horizon, ground;
              uniform bool coast, offshore;
              void main(){
                vec3 d = normalize(ray);
                float a = atan(d.z, d.x);
                float ridge = .05 + .035 * sin(7.*a) + .012 * sin(19.*a);
                vec3 above = mix(zenith, horizon, exp(-3.8*max(0.,d.y)));
                vec3 base = ground * (d.y > -.02 ? .44 : .96);
                if (offshore) { ridge = 0.; base = horizon*.27; }
                if (coast) {
                  float canopy = smoothstep(-.55,.6,sin(6.*a)+.32*sin(21.*a));
                  ridge = .02 + canopy * .26;
                  base = mix(base, mix(horizon*.38,vec3(.85,.42,.55)*length(horizon),canopy),smoothstep(-.28,.06,d.y));
                }
                gl_FragColor = vec4(mix(base, above, smoothstep(ridge,ridge+.009,d.y)),1.);
              }
            `} />
          </mesh>}

          {/* 炼狱停车场：随时段变化的天际光带与补光 */}
          <group>
            <Lightformer
              form="rect"
              color={light.key}
              intensity={light.power + 0.6}
              onUpdate={lookAtOrigin}
              position={light.sun}
              scale={[16, 4, 1]}
            />
            <Lightformer
              form="rect"
              color={light.fill}
              intensity={3.4}
              onUpdate={lookAtOrigin}
              position={[-14, 8, -10]}
              scale={[18, 6, 1]}
            />
            <Lightformer
              form="rect"
              color={light.horizon}
              intensity={2.6}
              onUpdate={lookAtOrigin}
              position={[0, 12, 0]}
              scale={[22, 14, 1]}
            />
            {[-1, 1].map(side => (
              <Lightformer key={side} form="rect" color={light.fill}
                position={[side * 3, 3, side * 12]} scale={[15, 1.8, 1]}
                intensity={weather.period === "night" ? 9 : 6} onUpdate={lookAtOrigin} />
            ))}
          </group>
        </group>
      </Environment>

      {/* 冷蓝天光 + 暖褐地面反射 */}
      <hemisphereLight
        color={light.fill}
        groundColor={theme === "desert" ? "#a45936" : "#41383b"}
        intensity={light.ambient}
      />
      <ambientLight intensity={light.ambient * 0.16} color="#c9d4e3" />

      {/* 单一持久化主方向光：游戏日光或月光 */}
      <directionalLight
        castShadow
        position={light.sun}
        color={light.key}
        intensity={light.power}
        shadow-radius={weather.rain ? 4 : 2.2}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={0.5}
        shadow-camera-far={80}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
      />
    </>
  );
});
