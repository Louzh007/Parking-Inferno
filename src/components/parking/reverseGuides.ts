import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  MeshBasicMaterial,
} from "three";

const SEGMENTS = 24;
const GUIDE_LENGTH = 2.1;
const GUIDE_HEIGHT = 0.023;
const LINE_HALF_WIDTH = 0.033;
const BUMPER_GAP = 0.07;

export function createReverseGuides(halfWidth: number, rearX: number, wheelbase: number) {
  const group = new Group();
  const yellow = new Color("#ffd500").multiplyScalar(1.4);
  const red = new Color("#ff3912");
  const material = new MeshBasicMaterial({
    side: DoubleSide,
    vertexColors: true,
    depthWrite: false,
    toneMapped: false,
  });

  const verticesPerLine = (SEGMENTS + 1) * 2;
  const positions = new Float32Array(verticesPerLine * 2 * 3);
  const colors = new Float32Array(positions.length);
  const indices: number[] = [];
  const positionAttribute = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", positionAttribute);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));

  for (let line = 0; line < 2; line++) {
    for (let sample = 0; sample <= SEGMENTS; sample++) {
      const first = line * verticesPerLine + sample * 2;
      const color = sample < 4 ? red : yellow;
      color.toArray(colors, first * 3);
      color.toArray(colors, (first + 1) * 3);
      if (sample < SEGMENTS) {
        indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
      }
    }
  }

  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // Draw after the pavement while still letting obstacles occlude the guides.
  mesh.renderOrder = 3;
  group.add(mesh);

  let previousAngle = Number.NaN;
  function update(steeringAngle: number) {
    // Match the steering dead zone in GameCar.
    const angle = Math.abs(steeringAngle) < 0.01 ? 0 : steeringAngle;
    if (angle === previousAngle) return;
    previousAngle = angle;
    const curvature = Math.tan(angle) / wheelbase;
    const bumperX = rearX - BUMPER_GAP;

    for (let sample = 0; sample <= SEGMENTS; sample++) {
      const distance = GUIDE_LENGTH * sample / SEGMENTS;
      const yaw = -distance * curvature;
      const sinYaw = Math.sin(yaw);
      const cosYaw = Math.cos(yaw);
      // Integrate motion along GameCar's heading (cos(yaw), -sin(yaw)).
      const carX = curvature === 0 ? -distance : sinYaw / curvature;
      const carZ = curvature === 0 ? 0 : (cosYaw - 1) / curvature;

      for (let line = 0; line < 2; line++) {
        const sideZ = (line === 0 ? -1 : 1) * (halfWidth + 0.04);
        for (let edge = 0; edge < 2; edge++) {
          const localZ = sideZ + (edge === 0 ? -LINE_HALF_WIDTH : LINE_HALF_WIDTH);
          const index = (line * verticesPerLine + sample * 2 + edge) * 3;
          positions[index] = carX + bumperX * cosYaw + localZ * sinYaw;
          positions[index + 1] = GUIDE_HEIGHT;
          positions[index + 2] = carZ - bumperX * sinYaw + localZ * cosYaw;
        }
      }
    }

    positionAttribute.needsUpdate = true;
  }

  update(0);

  return {
    group,
    update,
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
