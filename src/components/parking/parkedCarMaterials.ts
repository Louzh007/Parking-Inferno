import * as THREE from "three";

export const PASSENGER_CAR_PACK = "./models/parked-cars/passenger-pack.glb";

// 从车身贴图的底色取参考亮度，保留烘焙的明暗变化。SUV 已经是黑色贴图。
const PARKED_CAR_PAINT_PEAKS: Partial<Record<string, number>> = {
  passenger_compact_paint: 1,
  passenger_coupe_paint: 0.83,
  passenger_hatchback_paint: 1,
  passenger_minivan_paint: 0.112,
  passenger_offroad_paint: 0.03,
  passenger_pickup_paint: 0.139,
  passenger_sedan_paint: 0.347,
  passenger_sport_paint: 0.99,
  passenger_wagon_paint: 0.35,
};
// 车模使用封闭的车窗表面，以深灰底色和柔和反光表现贴膜玻璃。
const PARKED_CAR_GLASS_MATERIAL = new THREE.MeshPhysicalMaterial({
  name: "passenger_glass",
  color: "#243039",
  metalness: 0.18,
  roughness: 0.17,
  specularIntensity: 0.8,
  side: THREE.DoubleSide,
});
// 视角变化时，车窗掠射反光增强，窗框下沿保留内饰投下的暗带。
PARKED_CAR_GLASS_MATERIAL.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float windowHeight;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nwindowHeight = position.y;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float windowHeight;")
    .replace("#include <opaque_fragment>", `
      float viewAngle = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
      float shoulder = smoothstep(.86, 1.42, windowHeight);
      outgoingLight *= .56 + shoulder * .56 + .55 * pow(1. - viewAngle, 2.);
      #include <opaque_fragment>`);
};
const parkedCarPaintMaterials = new WeakMap<THREE.MeshStandardMaterial, Map<string, THREE.MeshStandardMaterial>>();

export function getParkedCarMaterial(material: THREE.Material, paintColor: string): THREE.Material {
  if (material.name === PARKED_CAR_GLASS_MATERIAL.name) return PARKED_CAR_GLASS_MATERIAL;

  if (!(material instanceof THREE.MeshStandardMaterial) || !/^passenger_.*_paint$/.test(material.name)) {
    return material;
  }

  let paints = parkedCarPaintMaterials.get(material);
  if (!paints) {
    paints = new Map();
    parkedCarPaintMaterials.set(material, paints);
  }
  const paintPeak = PARKED_CAR_PAINT_PEAKS[material.name];
  const cacheKey = paintPeak ? paintColor : "original";
  const cached = paints.get(cacheKey);
  if (cached) return cached;

  const paint = material.clone();
  const tint = new THREE.Color(paintColor);
  paint.metalness *= 0.68;
  paint.onBeforeCompile = (shader) => {
    if (paintPeak) {
      shader.uniforms.uParkedCarTint = { value: tint };
      shader.uniforms.uParkedCarPaintPeak = { value: paintPeak };
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform vec3 uParkedCarTint;
          uniform float uParkedCarPaintPeak;`)
        .replace("#include <map_fragment>", `#include <map_fragment>
          vec3 bodyTexel = diffuseColor.rgb;
          float peak = max(bodyTexel.r, max(bodyTexel.g, bodyTexel.b));
          float low = min(bodyTexel.r, min(bodyTexel.g, bodyTexel.b));
          float saturation = (peak - low) / max(peak, 0.001);
          float paintMask = smoothstep(0.2, 0.55, saturation);
          float paintShade = clamp(peak / uParkedCarPaintPeak, 0.0, 1.18);
          diffuseColor.rgb = mix(vec3(luminance(bodyTexel)), uParkedCarTint * paintShade, paintMask);`);
    }
    // 保留烘焙细节，车身下沿略带路尘，车顶与肩线反光更清晰。
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float rockerDust;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nrockerDust = 1. - smoothstep(.10, .67, position.y);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float rockerDust;")
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.082,.074,.063), rockerDust * .14);
        roughnessFactor = mix(.23, .77, roughnessFactor) + .15 * rockerDust;`);
  };
  paint.customProgramCacheKey = () => paintPeak ? "parked-car-tinted-paint" : "parked-car-paint";
  paints.set(cacheKey, paint);
  return paint;
}
