import {
  Box3, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Vector3, type Object3D,
} from "three";

// Axis points towards the driver, in carbodyParent coordinates.
const columns: Record<string, { center: Vector3; axis: Vector3 }> = {
  "xiaomi su7-action3": {
    center: new Vector3(.5456, .6143, -.45142),
    axis: new Vector3(-1, Math.tan(Math.PI / 12), 0).normalize(),
  },
  su7U2: {
    center: new Vector3(.5422, .6511, -.45273),
    axis: new Vector3(-1, Math.tan(Math.PI / 12), 0).normalize(),
  },
  "xiaomi-yu7": {
    center: new Vector3(.18252, .33046, -.18712),
    axis: new Vector3(-.91626, .40059, 0).normalize(),
  },
};

// A compact visual range keeps keyboard steering readable without a driver
// performing hand-over-hand turns. The actual road-wheel angle is untouched.
const LOCK_ANGLE = Math.PI * 2 / 3;
export const STEERING_LOCK_DEG = 120;
const MAX_RATE = Math.PI * 1.8;
const RESPONSE = 22;

export function createWheelMotion() {
  let angle = 0;
  let velocity = 0;
  let initialized = false;
  return (input: number, delta: number) => {
    const target = Math.max(-1, Math.min(1, input)) * LOCK_ANGLE;
    // Preserve the current pose when switching cameras mid-turn.
    if (!initialized) {
      initialized = true;
      angle = target;
      return angle;
    }
    const dt = Math.min(delta, 1/15);
    // Closed-form critically damped spring. Bound the speed of the visual
    // return when the front wheels rapidly centre on key release.
    const error = angle - target;
    const decay = Math.exp(-RESPONSE * dt);
    const slope = velocity + RESPONSE * error;
    const next = target + (error + slope * dt) * decay;
    const step = MAX_RATE * dt;
    velocity = Math.max(-MAX_RATE, Math.min(MAX_RATE, (velocity - RESPONSE * slope * dt) * decay));
    angle += Math.max(-step, Math.min(step, next - angle));
    if (Math.abs(angle - target) < .0002 && Math.abs(velocity) < .004) {
      angle = target;
      velocity = 0;
    }
    return angle;
  };
}

function indexView(source: BufferGeometry, indices: Uint32Array | Uint16Array) {
  const view = new BufferGeometry();
  // Vertices, UVs and normals stay in the GLTF's original buffers.
  for (const [name, attribute] of Object.entries(source.attributes)) view.setAttribute(name, attribute);
  view.setIndex(new BufferAttribute(indices, 1));
  view.boundingSphere = source.boundingSphere;
  return view;
}

// The column and wheel share a material and meet at the hub. Keep an entire
// connected piece fixed if any of it extends outside the rotating assembly.
function separate(source: BufferGeometry, toBody: Matrix4, center: Vector3, yu7: boolean) {
  const position = source.getAttribute("position");
  const index = source.index;
  if (!index || !position) return;
  const inside = new Uint8Array(position.count);
  const v = new Vector3();
  let candidates = 0;
  for (let i=0; i<position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(toBody);
    if (yu7) {
      if (v.y < .24) continue;
    } else {
      v.sub(center);
      const depth = v.x - .26795 * v.y;
      const height = .259 * v.x + .966 * v.y;
      if (height*height + v.z*v.z > .22*.22 || depth < -.07 ||
        depth > (Math.abs(v.z) < .09 ? .074 : .035)) continue;
    }
    inside[i] = 1;
    candidates++;
  }
  if (!candidates) return;

  const ids = index.array;
  let changed;
  do {
    changed = false;
    for (let i=0; i<ids.length; i+=3) {
      const a = ids[i], b = ids[i+1], c = ids[i+2];
      if (inside[a] === inside[b] && inside[b] === inside[c]) continue;
      inside[a] = inside[b] = inside[c] = 0;
      changed = true;
    }
  } while (changed);

  let count = 0;
  for (let i=0; i<ids.length; i+=3) if (inside[ids[i]]) count += 3;
  if (!count) return;
  const Index = position.count >= 65535 ? Uint32Array : Uint16Array;
  const rotating = new Index(count);
  const fixed = new Index(ids.length - count);
  let w = 0, f = 0;
  for (const id of ids) {
    if (inside[id]) rotating[w++] = id;
    else fixed[f++] = id;
  }
  return { wheel: indexView(source, rotating), rest: indexView(source, fixed) };
}

export function createSteeringWheel(scene: Object3D, vehicleId: string) {
  const body = scene.getObjectByName("carbodyParent");
  const column = columns[vehicleId];
  if (!body || !column) return;
  const yu7 = vehicleId === "xiaomi-yu7";
  const pivot = new Group();
  pivot.name = "cockpit-steering-wheel";
  pivot.position.copy(column.center);
  const pieces: { mesh: Mesh; original: BufferGeometry; rest: BufferGeometry; wheel: BufferGeometry }[] = [];
  const region = new Box3().setFromCenterAndSize(column.center, new Vector3(.23,.46,.46));
  const bounds = new Box3();
  body.updateWorldMatrix(true, true);
  const inverse = body.matrixWorld.clone().invert();
  body.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !mesh.geometry.index) return;
    if (yu7 && mesh.material.name !== "YU7_INT_SW") return;
    const original = mesh.geometry;
    const toBody = new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    if (original.boundingBox && !bounds.copy(original.boundingBox).applyMatrix4(toBody).intersectsBox(region)) return;
    const split = separate(original, toBody, column.center, yu7);
    if (!split) return;
    pieces.push({ mesh, original, ...split });
    mesh.geometry = split.rest;
    const part = new Mesh(split.wheel, mesh.material);
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    part.applyMatrix4(toBody);
    part.position.sub(column.center);
    pivot.add(part);
  });
  body.add(pivot);
  const motion = createWheelMotion();
  return {
    update(frontAngle: number, maxAngle: number, delta: number) {
      const angle = motion(frontAngle / maxAngle, delta);
      pivot.quaternion.setFromAxisAngle(column.axis, angle);
      return angle;
    },
    dispose() {
      pivot.removeFromParent();
      for (const { mesh, original, rest, wheel } of pieces) {
        mesh.geometry = original;
        rest.dispose();
        wheel.dispose();
      }
    },
  };
}
