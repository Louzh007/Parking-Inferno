import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";

const hullCache = new WeakMap<THREE.Object3D, { points: Float32Array; geometry: ConvexGeometry }>();
const shadowMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/**
 * 从车模实际网格提取凸包顶点（模型自身局部坐标，Y 向上）。
 *
 * 旧实现直接使用 Box3，长方体四个角会超出圆润的车头、车尾和车身收窄处，
 * 看起来没碰到就已经报碰撞。凸包贴合车身轮廓，同一款车的所有占位车共用一次计算。
 */
function parkedCarHull(model: THREE.Object3D) {
  const cached = hullCache.get(model);
  if (cached) return cached;

  model.updateWorldMatrix(true, true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const meshToModel = new THREE.Matrix4();
  const points: THREE.Vector3[] = [];

  model.traverse((part) => {
    if (!(part as THREE.Mesh).isMesh) return;
    const mesh = part as THREE.Mesh;
    // 接触阴影不是车体，不能参与碰撞轮廓。
    if (mesh.userData.contactShadow) return;
    const position = mesh.geometry.getAttribute("position");
    if (!position) return;

    mesh.updateWorldMatrix(true, false);
    meshToModel.multiplyMatrices(toModel, mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      points.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(meshToModel));
    }
  });

  const hullGeometry = new ConvexGeometry(points);
  const hullPosition = hullGeometry.getAttribute("position");
  // ConvexGeometry 按三角面输出重复顶点；只把独立顶点交给 Rapier 建凸包。
  const seen = new Set<string>();
  const hull: number[] = [];
  for (let i = 0; i < hullPosition.count; i++) {
    const x = hullPosition.getX(i);
    const y = hullPosition.getY(i);
    const z = hullPosition.getZ(i);
    const key = `${Math.round(x * 1e4)}:${Math.round(y * 1e4)}:${Math.round(z * 1e4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hull.push(x, y, z);
  }
  // 同一个凸包用于碰撞检测和投影。深度贴图只需要顶点位置。
  hullGeometry.deleteAttribute("normal");
  const result = { points: new Float32Array(hull), geometry: hullGeometry };
  hullCache.set(model, result);
  return result;
}

export function parkedCarHullPoints(model: THREE.Object3D) {
  return parkedCarHull(model).points;
}

export function parkedCarShadow(model: THREE.Object3D) {
  const shadow = new THREE.Mesh(parkedCarHull(model).geometry, shadowMaterial);
  shadow.castShadow = true;
  shadow.userData.shadowProxy = true;
  shadow.raycast = () => {};
  return shadow;
}

/**
 * 把模型局部坐标的凸包顶点按占位车的缩放和朝向烘焙到刚体局部坐标。
 * 视觉模型是「外层 scale × 内层 rotation.y = heading」，碰撞体必须使用同一变换。
 */
export function transformParkedCarHullPoints(
  points: Float32Array,
  scale: number,
  rotationY: number,
): Float32Array {
  if (scale === 1 && rotationY === 0) return points;
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const transformed = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i] * scale;
    const y = points[i + 1] * scale;
    const z = points[i + 2] * scale;
    // Three.js 绕 Y 轴旋转矩阵：x' = x·cos + z·sin，z' = -x·sin + z·cos。
    transformed[i] = x * cos + z * sin;
    transformed[i + 1] = y;
    transformed[i + 2] = -x * sin + z * cos;
  }
  return transformed;
}
