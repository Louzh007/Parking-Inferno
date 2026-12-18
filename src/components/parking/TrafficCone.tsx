import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** 沿用旧道具约 0.25 × 0.30 的占地与高度；纹理和几何在所有实例间共享。 */
function makeConeResources() {
  const textureWidth = 256;
  const textureHeight = 512;
  const colors = new Uint8Array(textureWidth * textureHeight * 4);
  const roughness = new Uint8Array(colors.length);
  const bump = new Uint8Array(colors.length);
  const noise = (x: number, y: number) => {
    const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
  for (let y = 0; y < textureHeight; y++) {
    const v = y / (textureHeight - 1);
    const band = (v > 0.32 && v < 0.46) || (v > 0.65 && v < 0.77);
    for (let x = 0; x < textureWidth; x++) {
      const grain = noise(x, y);
      const patch = noise(Math.floor(x / 5), Math.floor(y / 7));
      // 反光带缺口与细长擦痕露出底层橙塑料；底部积灰更明显。
      const scrape = noise(Math.floor(x / 2), Math.floor(y / 17)) > 0.965 && grain > 0.35;
      const reflective = band && !scrape && !(patch > 0.94 && grain > 0.6);
      const dirt = Math.max(0, 0.27 - v) * 1.3 + Math.max(0, patch - 0.75) * 0.22;
      const fleck = grain > 0.985 ? 0.72 : 1;
      const fade = (1 - dirt) * fleck;
      const color = reflective ? [224, 218, 190] : [230, 83, 26];
      const i = (y * textureWidth + x) * 4;
      colors.set(color.map((channel) => Math.max(0, channel * fade + (grain - 0.5) * 9)).concat(255), i);
      const rough = reflective ? 133 : 188;
      const r = Math.min(255, rough + dirt * 90 + (grain - 0.5) * 28);
      roughness.set([r, r, r, 255], i);
      const h = 124 + grain * 14 - (scrape ? 12 : 0);
      bump.set([h, h, h, 255], i);
    }
  }
  function texture(data: Uint8Array, srgb = false) {
    const result = new THREE.DataTexture(data, textureWidth, textureHeight);
    result.wrapS = THREE.RepeatWrapping;
    result.wrapT = THREE.ClampToEdgeWrapping;
    result.generateMipmaps = true;
    result.minFilter = THREE.LinearMipmapLinearFilter;
    result.magFilter = THREE.LinearFilter;
    result.anisotropy = 4;
    if (srgb) result.colorSpace = THREE.SRGBColorSpace;
    result.needsUpdate = true;
    return result;
  }
  const shellMaterial = new THREE.MeshStandardMaterial({
    map: texture(colors, true),
    roughnessMap: texture(roughness),
    bumpMap: texture(bump),
    bumpScale: 0.00045,
    roughness: 1,
    metalness: 0.015,
  });
  const rubberMaterial = new THREE.MeshStandardMaterial({
    color: "#272b2b",
    roughness: 0.96,
    metalness: 0,
  });

  // 细分轮廓保留底部圆肩、收口与中空提拿孔，侧面仍是平滑锥面。
  const shell = new THREE.LatheGeometry([
    new THREE.Vector2(0.099, 0.027),
    new THREE.Vector2(0.104, 0.032),
    new THREE.Vector2(0.101, 0.043),
    new THREE.Vector2(0.096, 0.055),
    new THREE.Vector2(0.024, 0.274),
    new THREE.Vector2(0.019, 0.292),
    new THREE.Vector2(0.017, 0.3),
    new THREE.Vector2(0.011, 0.3),
    new THREE.Vector2(0.011, 0.282),
  ], 48);
  // Lathe 的默认 V 按轮廓点编号分配；改成高度后两条反光带才是等高水平带。
  const shellPoints = shell.attributes.position;
  const shellUvs = shell.attributes.uv;
  for (let i = 0; i < shellPoints.count; i++) {
    shellUvs.setY(i, (shellPoints.getY(i) - 0.027) / 0.273);
  }
  shellUvs.needsUpdate = true;

  const outline = new THREE.Shape();
  const corner = 0.017;
  const half = 0.121;
  outline.moveTo(-half + corner, -half);
  for (const [x, z] of [[half - corner, -half], [half, -half + corner],
    [half, half - corner], [half - corner, half], [-half + corner, half],
    [-half, half - corner], [-half, -half + corner], [-half + corner, -half]]) {
    outline.lineTo(x, z);
  }
  const base = new THREE.ExtrudeGeometry(outline, {
    depth: 0.018, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004,
    bevelSegments: 1, steps: 1, curveSegments: 1,
  }).rotateX(-Math.PI / 2).translate(0, 0.004, 0);
  const collar = new THREE.CylinderGeometry(0.105, 0.108, 0.008, 48)
    .translate(0, 0.027, 0).toNonIndexed();
  const hole = new THREE.CircleGeometry(0.0108, 24)
    .rotateX(-Math.PI / 2).translate(0, 0.282, 0).toNonIndexed();
  const rubber = mergeGeometries([base, collar, hole], false)!;
  base.dispose();
  collar.dispose();
  hole.dispose();
  shell.computeBoundingBox();
  rubber.computeBoundingBox();
  return { shell, rubber, shellMaterial, rubberMaterial };
}

let sharedResources: ReturnType<typeof makeConeResources> | undefined;

/** 原创低面数路锥，无外部模型或图片请求；父级刚体负责碰撞及撞击反馈。 */
export default function TrafficCone() {
  const resources = sharedResources ??= makeConeResources();
  return (
    <group dispose={null}>
      <mesh geometry={resources.rubber} material={resources.rubberMaterial} castShadow receiveShadow />
      <mesh geometry={resources.shell} material={resources.shellMaterial} castShadow receiveShadow />
    </group>
  );
}
