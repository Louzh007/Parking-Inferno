import * as THREE from "three";
import { FlakesTexture } from "three/examples/jsm/textures/FlakesTexture.js";
import CSM from "three-custom-shader-material/vanilla";
import { animate } from "motion";
import type { AnimationPlaybackControlsWithThen } from "motion";

const prevColor = new THREE.Color("red");
const prevColorPerl = new THREE.Color("red");
const prevColorFlakes = new THREE.Color("silver");

let sharedFlakesNormalMap: THREE.CanvasTexture | null = null;

/**
 * 全局共享的金属颗粒法线贴图（带硬件 Mipmap 与各向异性过滤）。
 * 拉近时在受光区呈现细腻金属闪粉，中远距离由 GPU Mipmap 自动平滑，避免程序化噪点走样。
 */
function getSharedFlakesNormalMap(): THREE.CanvasTexture {
  if (sharedFlakesNormalMap) return sharedFlakesNormalMap;

  const texture = new THREE.CanvasTexture(new FlakesTexture(512, 512));
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(28, 28);
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  sharedFlakesNormalMap = texture;
  return texture;
}

export interface CarPaintMaterialOptions {
  /** 是否启用金属漆颗粒法线细节 */
  enableMicroDetail?: boolean;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec3 v_cpWorldNormal;
  varying vec3 v_cpViewDir;

  void main() {
    vec3 cp_worldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    v_cpWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
    v_cpViewDir = normalize(cameraPosition - cp_worldPos);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 v_cpWorldNormal;
  varying vec3 v_cpViewDir;

  uniform vec3 uColorPerl;
  uniform vec3 uColorPerlPrev;
  uniform vec3 uColorFlakes;
  uniform vec3 uColorFlakesPrev;
  uniform vec3 uColor;
  uniform vec3 uColorPrevious;
  uniform float uColorTransitionProgress;

  void main() {
    vec3 cp_n = normalize(v_cpWorldNormal);
    vec3 cp_v = normalize(v_cpViewDir);
    float cp_ndotv = clamp(dot(cp_n, cp_v), 0.0, 1.0);

    // 基础车漆色平滑过渡
    vec3 cp_baseColor = mix(uColorPrevious, uColor, uColorTransitionProgress);
    vec3 cp_perlTint = mix(uColorPerlPrev, uColorPerl, uColorTransitionProgress);
    vec3 cp_flakeTint = mix(uColorFlakesPrev, uColorFlakes, uColorTransitionProgress);

    // 柔和双层菲涅尔：正面保留饱满主色，中角度微带金属高光倾向，掠射角过渡到珠光色
    float cp_rim = clamp(1.0 - cp_ndotv, 0.0, 1.0);
    float cp_midFlop = smoothstep(0.15, 0.65, cp_rim) * 0.14;
    float cp_rimCurve = cp_rim * sqrt(max(cp_rim, 0.000001));
    float cp_perlFactor = smoothstep(0.28, 0.88, cp_rimCurve) * 0.38;

    vec3 cp_paintColor = mix(cp_baseColor, cp_flakeTint, cp_midFlop);
    cp_paintColor = mix(cp_paintColor, cp_perlTint, cp_perlFactor);

    csm_DiffuseColor.rgb = cp_paintColor;
  }
`;

export class CarPaintMaterial extends CSM<typeof THREE.MeshPhysicalMaterial> {
  declare normalMap: THREE.MeshPhysicalMaterial["normalMap"];

  constructor(
    baseMaterial?: THREE.Material,
    options: CarPaintMaterialOptions = {},
  ) {
    const enableMicroDetail = options.enableMicroDetail ?? true;
    const physicalBase = baseMaterial as
      | Partial<THREE.MeshPhysicalMaterial>
      | undefined;
    const normalMap =
      physicalBase?.normalMap ??
      (enableMicroDetail ? getSharedFlakesNormalMap() : null);

    super({
      baseMaterial: THREE.MeshPhysicalMaterial,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: prevColor.clone() },
        uColorPrevious: { value: prevColor.clone() },
        uColorPerl: { value: prevColorPerl.clone() },
        uColorPerlPrev: { value: prevColorPerl.clone() },
        uColorFlakes: { value: prevColorFlakes.clone() },
        uColorFlakesPrev: { value: prevColorFlakes.clone() },
        uColorTransitionProgress: { value: 0.0 },
      },
      metalness: 0.82,
      roughness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.9,
      toneMapped: true,
      aoMap: physicalBase?.aoMap ?? null,
      aoMapIntensity: 1.5,
      normalMap,
      normalScale: new THREE.Vector2(0.055, 0.055),
    });
  }

  _animation: AnimationPlaybackControlsWithThen | null = null;

  setColors(
    color: THREE.ColorRepresentation,
    colorPerl: THREE.ColorRepresentation = "red",
    colorFlakes: THREE.ColorRepresentation = "silver",
  ) {
    this.uniforms.uColorPrevious.value.copy(this.uniforms.uColor.value);
    this.uniforms.uColorPerlPrev.value.copy(this.uniforms.uColorPerl.value);
    this.uniforms.uColorFlakesPrev.value.copy(
      this.uniforms.uColorFlakes.value,
    );
    prevColor.copy(this.uniforms.uColor.value);
    prevColorPerl.copy(this.uniforms.uColorPerl.value);
    prevColorFlakes.copy(this.uniforms.uColorFlakes.value);
    this.uniforms.uColor.value.set(color);
    this.uniforms.uColorPerl.value.set(colorPerl);
    this.uniforms.uColorFlakes.value.set(colorFlakes);
    this.uniforms.uColorTransitionProgress.value = 0.0;

    if (this._animation) {
      this._animation.complete();
    }
    this._animation = animate(0, 1, {
      onUpdate: (v) => {
        this.uniforms.uColorTransitionProgress.value = v;
      },
      duration: 1,
    });
  }

  override dispose() {
    this._animation?.stop();
    this._animation = null;
    // 防止 disposeVehicleScene 销毁全局共享的金属颗粒贴图
    if (this.normalMap === sharedFlakesNormalMap) {
      this.normalMap = null;
    }
    super.dispose();
  }
}
