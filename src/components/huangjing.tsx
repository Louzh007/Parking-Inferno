import { useDrivingEnvironment } from "../config/drivingEnvironment";
import type { LevelTheme } from "../config/gameLevels";
import { DETAIL_LAYER } from "./parking/sceneLayers";
import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const FOG_NEAR = 10;
const FOG_FAR = 40;

// =================================================================
// --- 游戏模式（参考 C）：焦土掠风不规则灰烬薄片（NormalBlending） ---
// =================================================================
const ashVertexShader = /* glsl */ `
  attribute vec4 aSeed; // x: speedScale, y: sizeScale, z: phase, w: shade

  uniform float uTime;
  uniform float uSnow;
  uniform float uOpacity;
  uniform float uScale;
  uniform vec2 uCameraXZ;
  uniform float uBoxXZ;
  uniform float uYMin;
  uniform float uYMax;

  varying float vAlpha;
  varying float vRot;
  varying float vTumble;
  varying float vShade;
  varying float vShapeSeed;

  void main() {
    // 统一宏观斜向强侧风（+X 主风 + +Z 侧风），彻底告别无序乱撞
    vec2 windDir = normalize(vec2(1.0, 0.36));
    float speed = mix(2.2, 4.1, aSeed.x) * mix(1., .27, uSnow);
    float phase = aSeed.z * 6.2831853;

    // 顺风横掠 + 轻微沉降 + 柔和风中摇曳
    vec3 drift;
    drift.x = windDir.x * speed * uTime + sin(uTime * 0.9 + phase) * 0.42;
    drift.z = windDir.y * speed * uTime + cos(uTime * 0.8 + phase * 1.3) * 0.36;
    float fall = mix(mix(.16, .38, aSeed.x), mix(.47, .94, aSeed.y), uSnow);
    drift.y = -fall * uTime + sin(uTime * 1.25 + phase * .7) * mix(.24, .09, uSnow);

    vec3 pos = position + drift;

    float halfBox = uBoxXZ * 0.5;
    pos.x = mod(pos.x - uCameraXZ.x + halfBox, uBoxXZ) - halfBox + uCameraXZ.x;
    pos.z = mod(pos.z - uCameraXZ.y + halfBox, uBoxXZ) - halfBox + uCameraXZ.y;

    float ySpan = max(uYMax - uYMin, 0.001);
    pos.y = mod(pos.y - uYMin, ySpan) + uYMin;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = -mvPosition.z;

    // 拉开大小层次：少量较大灰片营造景深
    float worldSize = mix(0.085, 0.24, aSeed.y * aSeed.y) * mix(1., .66, uSnow);
    gl_PointSize = clamp(worldSize * (uScale / max(dist, 0.2)), 1.5, 22.0);
    gl_Position = projectionMatrix * mvPosition;

    float depth = length(mvPosition.xyz);
    float farFade = 1.0 - smoothstep(${FOG_NEAR.toFixed(1)}, ${(FOG_FAR - 4).toFixed(1)}, depth);
    // 粒子循环到另一侧前先淡出。
    farFade *= 1. - smoothstep(halfBox * .72, halfBox, depth);
    float nearFade = smoothstep(1.4, 3.6, depth);
    float topFade = 1.0 - smoothstep(uYMax - 1.2, uYMax, pos.y);
    float bottomFade = smoothstep(uYMin, uYMin + 0.6, pos.y);

    vAlpha = uOpacity * farFade * nearFade * topFade * bottomFade * mix(0.28, 0.62, aSeed.w);
    vRot = phase + uTime * mix(-1.8, 1.8, aSeed.x);
    vTumble = phase * 1.7 + uTime * mix(1.6, 3.6, aSeed.y);
    vShade = aSeed.w;
    vShapeSeed = phase;
  }
`;

const ashFragmentShader = /* glsl */ `
  uniform vec3 uDark, uLight;
  uniform float uSnow, uDaylight;
  varying float vAlpha;
  varying float vRot;
  varying float vTumble;
  varying float vShade;
  varying float vShapeSeed;

  void main() {
    if (vAlpha <= 0.01) discard;

    vec2 uv = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    vec2 p = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);

    // 模拟灰烬薄片在风中的 3D 翻面压扁效果
    float flip = mix(mix(.36, .68, uSnow), 1., abs(cos(vTumble)));
    p.y /= flip;

    // 程序化生成不规则焦炭薄片多边形轮廓（每颗形状各不相同）
    float angle = dot(p, p) > 0.000001 ? atan(p.y, p.x) : 0.0;
    float edgeRadius = 0.34
      + 0.08 * cos(angle * 3.0 + vShapeSeed)
      + 0.055 * sin(angle * 5.0 - vShapeSeed * 1.7)
      + 0.03 * cos(angle * 2.0 + vShapeSeed * 0.5);

    float d = length(p);
    edgeRadius = mix(edgeRadius, .33, .65 * uSnow);
    float mask = 1.0 - smoothstep(edgeRadius - .09 - .08*uSnow, edgeRadius + .04 + .08*uSnow, d);
    if (mask < 0.05) discard;

    // 随翻面角度微调受光。
    float lightBoost = 0.85 + 0.25 * abs(cos(vTumble));
    // 日光下，翻到亮面的碎片反射更多天光。
    float shine = uDaylight * smoothstep(.55, 1., vShade) * flip;
    vec3 col = mix(uDark, uLight, vShade) * (lightBoost + shine);

    gl_FragColor = vec4(col, mask * vAlpha);
  }
`;

// =================================================================
// --- 游戏模式（参考 C）：掠风拉长余烬火丝（AdditiveBlending） ---
// =================================================================
const emberVertexShader = /* glsl */ `
  attribute vec4 aSeed; // x: speedScale, y: sizeScale, z: phase, w: heat

  uniform float uTime;
  uniform float uOpacity;
  uniform float uScale;
  uniform vec2 uCameraXZ;
  uniform float uBoxXZ;
  uniform float uYMin;
  uniform float uYMax;

  varying float vAlpha;
  varying float vHeat;
  varying float vPulse;
  varying vec2 vScreenDir;

  void main() {
    // 与灰烬共享同一宏观风向，但火丝更轻更快、略带热气流斜升
    vec2 windDir = normalize(vec2(1.0, 0.36));
    float speed = mix(4.0, 6.8, aSeed.x);
    float phase = aSeed.z * 6.2831853;
    float rise = mix(0.14, 0.46, aSeed.w);

    vec3 drift;
    drift.x = windDir.x * speed * uTime + sin(uTime * 1.4 + phase) * 0.28;
    drift.z = windDir.y * speed * uTime + cos(uTime * 1.2 + phase * 1.1) * 0.24;
    drift.y = rise * uTime + sin(uTime * 1.7 + phase) * 0.22;

    vec3 pos = position + drift;

    float halfBox = uBoxXZ * 0.5;
    pos.x = mod(pos.x - uCameraXZ.x + halfBox, uBoxXZ) - halfBox + uCameraXZ.x;
    pos.z = mod(pos.z - uCameraXZ.y + halfBox, uBoxXZ) - halfBox + uCameraXZ.y;

    float ySpan = max(uYMax - uYMin, 0.001);
    pos.y = mod(pos.y - uYMin, ySpan) + uYMin;

    // 把世界速度方向投影到屏幕空间，确保任意镜头角度下火丝都精准沿运动方向拉长
    vec3 worldVel = vec3(windDir.x * speed, rise, windDir.y * speed);
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vec4 clipPos = projectionMatrix * mvPos;
    vec4 clipNext = projectionMatrix * (modelViewMatrix * vec4(pos + worldVel * 0.16, 1.0));

    vec2 ndcPos = clipPos.xy / max(abs(clipPos.w), 0.001);
    vec2 ndcNext = clipNext.xy / max(abs(clipNext.w), 0.001);
    vec2 dir = ndcNext - ndcPos;
    float dirLen = length(dir);
    vScreenDir = dirLen > 0.0005 ? (dir / dirLen) : vec2(1.0, 0.0);

    float dist = -mvPos.z;
    float worldSize = mix(0.24, 0.48, aSeed.y);
    gl_PointSize = clamp(worldSize * (uScale / max(dist, 0.25)), 3.0, 28.0);
    gl_Position = clipPos;

    float depth = length(mvPos.xyz);
    float farFade = 1.0 - smoothstep(${FOG_NEAR.toFixed(1)}, ${(FOG_FAR - 2).toFixed(1)}, depth);
    farFade *= 1. - smoothstep(halfBox * .72, halfBox, depth);
    float nearFade = smoothstep(1.5, 3.8, depth);
    float topFade = 1.0 - smoothstep(uYMax - 1.5, uYMax, pos.y);
    float bottomFade = smoothstep(uYMin, uYMin + 0.5, pos.y);

    vPulse = 0.45 + 0.55 * sin(uTime * mix(3.2, 6.2, aSeed.x) + phase);
    vHeat = aSeed.w;
    vAlpha = uOpacity * farFade * nearFade * topFade * bottomFade * (0.45 + 0.55 * vPulse);
  }
`;

const emberFragmentShader = /* glsl */ `
  uniform vec3 uDark, uLight;
  varying float vAlpha;
  varying float vHeat;
  varying float vPulse;
  varying vec2 vScreenDir;

  void main() {
    if (vAlpha <= 0.01) discard;

    // 注意 gl_PointCoord 的 Y 轴朝下，而 NDC Y 轴朝上，翻转 Y 对齐屏幕运动方向
    vec2 uv = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
    vec2 fwd = vScreenDir;
    vec2 side = vec2(-fwd.y, fwd.x);

    float along = dot(uv, fwd);
    float across = dot(uv, side);

    // 拉长成流线型火星丝（头亮圆、尾细长）
    float stretchX = along * 2.15;
    float stretchY = across * 9.5;
    float r = length(vec2(stretchX, stretchY));
    float core = exp(-r * r * 3.4);

    // 前端偏炽亮、后端柔和拖尾衰减
    float tailBias = smoothstep(-0.48, 0.22, along);
    float intensity = core * mix(0.55, 1.0, tailBias);
    if (intensity < 0.03) discard;

    vec3 col = mix(uDark, uLight, clamp(core * 0.85 + vHeat * 0.35 * vPulse, 0.0, 1.0));

    gl_FragColor = vec4(col * intensity, intensity * vAlpha);
  }
`;

// 沿用旧城区的薄片和亮丝两层。线性颜色允许亮丝略高于 1。
type Palette = [THREE.Color, THREE.Color];
type DriftStyle = { flakes: Palette; glints?: Palette };
const styles: Record<"city" | "roof" | "carrier" | "iceland", DriftStyle> = {
  city: {
    flakes: [new THREE.Color(.26, .23, .22), new THREE.Color(.56, .52, .49)],
    glints: [new THREE.Color(.95, .22, .05), new THREE.Color(1.55, .85, .26)],
  },
  roof: {
    flakes: [new THREE.Color(.33, .29, .22), new THREE.Color(.91, .78, .52)],
    glints: [new THREE.Color(.87, .5, .17), new THREE.Color(1.45, 1.14, .59)],
  },
  carrier: {
    flakes: [new THREE.Color(.26, .4, .56), new THREE.Color(.77, .91, 1.04)],
    glints: [new THREE.Color(.33, .63, .87), new THREE.Color(.98, 1.31, 1.58)],
  },
  iceland: {
    flakes: [new THREE.Color(.68, .85, 1.), new THREE.Color(1.4, 1.55, 1.67)],
  },
};

function WindLayer({ palette, box, snow = false, glints = false, opacity, daylight }: {
  palette: Palette;
  snow?: boolean;
  glints?: boolean;
  opacity: number;
  box: number;
  daylight?: boolean;
}) {
  const count = snow ? 1150 : glints ? 200 : 500;
  const { positions, seeds } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - .5) * box;
      positions[i * 3 + 1] = .15 + Math.random() * 10.35;
      positions[i * 3 + 2] = (Math.random() - .5) * box;
    }
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    return { positions, seeds };
  }, [box, count]);

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uScale: { value: 400 },
    uCameraXZ: { value: new THREE.Vector2() },
    uBoxXZ: { value: box },
    uYMin: { value: .15 },
    uYMax: { value: 10.5 },
    uDark: { value: palette[0] },
    uLight: { value: palette[1] },
    uSnow: { value: Number(snow) },
    uOpacity: { value: 1 },
    uDaylight: { value: 0 },
  }), [box, palette, snow]);

  useFrame(({ camera, gl, clock }) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uScale.value = gl.domElement.height * .5;
    uniforms.uCameraXZ.value.set(camera.position.x, camera.position.z);
    uniforms.uOpacity.value = opacity;
    uniforms.uDaylight.value = daylight ? 1 : 0;
  });

  return (
    <points frustumCulled={false} layers-mask={1 << DETAIL_LAYER}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[seeds, 4]} />
      </bufferGeometry>
      <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
        vertexShader={glints ? emberVertexShader : ashVertexShader}
        fragmentShader={glints ? emberFragmentShader : ashFragmentShader}
        blending={glints ? THREE.AdditiveBlending : THREE.NormalBlending} />
    </points>
  );
}

function WindParticles({ theme }: { theme?: LevelTheme }) {
  const { period, rain } = useDrivingEnvironment();
  if (theme === "garage") return null;
  const allDay = theme === "city" || theme === "roof" || theme === "carrier" || theme === "iceland";
  // 海岸、荒漠和自定义场地保留原来的黄昏条件。
  if (!allDay && (period !== "dusk" || rain)) return null;
  const style = allDay ? styles[theme] : styles.city;
  const snow = theme === "iceland";
  const daylight = period === "day" && !rain;
  const gain = rain ? .45 : daylight ? 1.3 : 1;
  const box = snow ? 32 : allDay ? 48 : 64;
  return (
    <group name="ambient-particles">
      <WindLayer palette={style.flakes} box={box} daylight={daylight} snow={snow} opacity={snow ? 1.42 : gain} />
      {style.glints && !rain && <WindLayer palette={style.glints} box={box} glints opacity={gain} />}
    </group>
  );
}

// 游戏的雾与天空由关卡内的 DrivingAtmosphere 统一管理。
export default function Huangjing({ theme }: { theme?: LevelTheme }) {
  return <WindParticles theme={theme} />;
}
