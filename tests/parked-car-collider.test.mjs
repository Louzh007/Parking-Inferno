import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const R = createRequire(require.resolve("@react-three/rapier"))("@dimforge/rapier3d-compat");
await R.init();
const { Box3, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } = require("three");
const bundled = await build({
  entryPoints: ["src/components/parking/parkedCarCollider.ts"],
  bundle: true,
  packages: "external",
  platform: "node",
  format: "cjs",
  write: false,
});
const mod = { exports: {} };
new Function("module", "require", bundled.outputFiles[0].text)(mod, require);
const { parkedCarHullPoints, parkedCarShadow, transformParkedCarHullPoints } = mod.exports;

const OCTAHEDRON = new Float32Array([
  1, 0, 0, -1, 0, 0,
  0, 1, 0, 0, -1, 0,
  0, 0, 1, 0, 0, -1,
]);

function octahedronModel() {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(OCTAHEDRON, 3));
  const model = new Group();
  model.add(new Mesh(geometry));
  // 接触阴影不应参与车身碰撞轮廓。
  const shadow = new Mesh(new BoxGeometry(8, 8, 8));
  shadow.userData.contactShadow = true;
  model.add(shadow);
  return model;
}

function boundsOf(points) {
  const box = new Box3();
  for (let i = 0; i < points.length; i += 3) {
    box.expandByPoint(new Vector3(points[i], points[i + 1], points[i + 2]));
  }
  return box;
}

function shapeIntersects(colliderDesc, position) {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  const body = world.createRigidBody(R.RigidBodyDesc.fixed());
  world.createCollider(colliderDesc, body);
  world.step();
  let hit = false;
  world.intersectionsWithShape(position, { x: 0, y: 0, z: 0, w: 1 },
    new R.Ball(0.01), () => { hit = true; return false; });
  world.free();
  return hit;
}

test("parked car hull is built from body vertices only", () => {
  const hull = parkedCarHullPoints(octahedronModel());
  assert.equal(hull.length / 3, 6);
  const bounds = boundsOf(hull);
  assert.deepEqual(bounds.min.toArray(), [-1, -1, -1]);
  assert.deepEqual(bounds.max.toArray(), [1, 1, 1]);
});

test("each parked car casts from its own invisible mesh using the shared collision hull", () => {
  const model = octahedronModel();
  const first = parkedCarShadow(model);
  const second = parkedCarShadow(model);
  assert.notEqual(first, second);
  assert.equal(first.geometry, second.geometry);
  assert.equal(first.geometry.getAttribute("position").count, 8 * 3);
  first.geometry.computeBoundingBox();
  assert.ok(first.geometry.boundingBox.equals(boundsOf(parkedCarHullPoints(model))));
  assert.equal(first.castShadow, true);
  assert.equal(first.material.visible, true);
  assert.equal(first.material.colorWrite, false);
  assert.equal(first.material.depthWrite, false);
  assert.equal(first.userData.shadowProxy, true);
  assert.equal(first.parent, null);
});

test("parked car hull transform matches visual scale and heading", () => {
  const transformed = transformParkedCarHullPoints(new Float32Array([1, 2, 3]), 2, Math.PI / 2);
  assert.ok(Math.abs(transformed[0] - 6) < 1e-6);
  assert.ok(Math.abs(transformed[1] - 4) < 1e-6);
  assert.ok(Math.abs(transformed[2] + 2) < 1e-6);
});

test("hull removes the empty bounding-box corners that caused false hits", () => {
  const hull = parkedCarHullPoints(octahedronModel());
  const corner = { x: 0.8, y: 0.8, z: 0.8 };
  assert.equal(shapeIntersects(R.ColliderDesc.cuboid(1, 1, 1), corner), true);
  assert.equal(shapeIntersects(R.ColliderDesc.convexHull(hull), corner), false);
});
