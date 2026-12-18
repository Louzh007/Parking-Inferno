import * as THREE from "three";

/** 浮点容差：角点在边界上也算在内 */
const EPS = 1e-3;
/** 车位旋转转四元数时复用，避免每帧 new Euler */
const _spotEulerForParking = new THREE.Euler();

/** 世界坐标下四角是否全部落在车位局部 XZ 矩形内（含边界；Y 不参与，只看平面停车） */
export function carCornersFullyInsideSpot(
  cornersWorld: THREE.Vector3[],
  spotPos: [number, number, number],
  spotRot: [number, number, number],
  spotWidth: number,
  spotDepth: number,
  invSpotQuat: THREE.Quaternion,
  delta: THREE.Vector3,
): boolean {
  const hw = spotWidth / 2 + EPS;
  const hd = spotDepth / 2 + EPS;
  const cx = spotPos[0];
  const cz = spotPos[2];
  // 世界偏移变到车位局部：local = inverse(q_spot) * (world - center)
  _spotEulerForParking.set(spotRot[0], spotRot[1], spotRot[2], "XYZ");
  invSpotQuat.setFromEuler(_spotEulerForParking).invert();

  for (let i = 0; i < 4; i++) {
    const c = cornersWorld[i];
    delta.set(c.x - cx, 0, c.z - cz);
    delta.applyQuaternion(invSpotQuat);
    // 与 ParkingSpotLines 里局部 X=宽、Z=深 一致
    if (Math.abs(delta.x) > hw || Math.abs(delta.z) > hd) {
      return false;
    }
  }
  return true;
}
