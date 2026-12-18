// Run: node --test tests/roads.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import RAPIER from "@dimforge/rapier3d-compat";

const built = await build({ entryPoints: [fileURLToPath(new URL("../src/config/roads.ts", import.meta.url))],
  bundle: true, write: false, format: "esm", platform: "node", target: "node22", logLevel: "silent" });
const roads = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const { createRoadNodes, createRoadNode, sampleRoad, roadPathData, roadFootprint,
  buildRoadCurbColliders, validateRoadShape, buildRoadCenterlineDashes, hasRoadCenterline,
  ROAD_REFERENCE_VEHICLE_WIDTH, ROAD_SIDE_CLEARANCE, ROAD_MEETING_CLEARANCE,
  ROAD_TWO_WAY_MIN_WIDTH, ROAD_CENTERLINE_DASH_LENGTH, ROAD_CENTERLINE_GAP_LENGTH } = roads;

const shape = (points) => ({ nodes: createRoadNodes(points), width: 3, curbWidth: 0.18, curbHeight: 0.38 });
const straight = () => shape([{ x: -5, z: 0 }, { x: 5, z: 0 }]);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} differs from ${expected}`);

test("a sampled cubic keeps clear lane width and exact endpoints", () => {
  const road = shape([{ x: -6, z: -2 }, { x: -2, z: -1 }, { x: 2, z: 1 }, { x: 6, z: 2 }]);
  assert.deepEqual(validateRoadShape(road), []);
  const samples = sampleRoad(road);
  assert.ok(samples.length > 100);
  assert.deepEqual(samples[0].center, { x: -6, z: -2 });
  assert.deepEqual(samples.at(-1).center, { x: 6, z: 2 });
  for (const [index, sample] of samples.entries()) {
    close(Math.hypot(sample.left.x - sample.right.x, sample.left.z - sample.right.z), road.width);
    close(sample.tangent.x ** 2 + sample.tangent.z ** 2, 1);
    if (index) assert.ok(sample.distance > samples[index - 1].distance);
  }
  assert.equal((roadPathData(road.nodes).match(/ C /g) ?? []).length, 3);
});

test("collapsed straight control handles remain usable without NaN or zero normals", () => {
  const road = { ...straight(), nodes: [createRoadNode(-5, 0), createRoadNode(5, 0)] };
  assert.deepEqual(validateRoadShape(road), []);
  const footprint = roadFootprint(road);
  close(Math.max(...footprint.map((p) => p.z)), 1.68);
  close(Math.min(...footprint.map((p) => p.z)), -1.68);
  assert.ok(sampleRoad(road).every((p) => Number.isFinite(p.tangent.x) && Number.isFinite(p.tangent.z)));
});

test("invalid dimensions, duplicated nodes, tight folds, and crossings are blocked", () => {
  assert.ok(validateRoadShape({ ...straight(), width: NaN }).length);
  assert.ok(validateRoadShape({ ...straight(), curbHeight: 0.05 }).length);
  assert.ok(validateRoadShape(shape([{ x: 0, z: 0 }, { x: 0, z: 0 }])).length);
  assert.ok(validateRoadShape(shape([{ x: -5, z: 0 }, { x: 0, z: 0 }, { x: -4, z: 0 }])).length);
  assert.ok(validateRoadShape(shape([{ x: -5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }, { x: 5, z: -4 }])).length);
  assert.ok(validateRoadShape({ ...straight(), nodes: [{ x: 1, z: 1 }] }).length);
});

test("a center divider requires enough net width for two vehicles and passing clearances", () => {
  const required = 2 * ROAD_REFERENCE_VEHICLE_WIDTH + 2 * ROAD_SIDE_CLEARANCE + ROAD_MEETING_CLEARANCE;
  close(ROAD_TWO_WAY_MIN_WIDTH, required);
  assert.ok(ROAD_TWO_WAY_MIN_WIDTH > 2 * ROAD_REFERENCE_VEHICLE_WIDTH);
  assert.equal(hasRoadCenterline(ROAD_TWO_WAY_MIN_WIDTH - 0.001), false);
  assert.equal(hasRoadCenterline(ROAD_TWO_WAY_MIN_WIDTH), true);
  assert.equal(hasRoadCenterline(ROAD_TWO_WAY_MIN_WIDTH + 0.001), true);
  assert.equal(hasRoadCenterline(NaN), false);
  assert.equal(hasRoadCenterline(Infinity), false);
  assert.deepEqual(buildRoadCenterlineDashes(straight()), [], "the default 3-unit road remains unmarked");
  assert.deepEqual(buildRoadCenterlineDashes({ ...straight(), curbWidth: 0.6 }), [], "wider curbs do not count as drivable width");
});

test("center dashes have exact arc-length intervals across Bezier segment joins", () => {
  const road = { ...shape([{ x: -6, z: -2 }, { x: -2, z: -1 }, { x: 2, z: 1 }, { x: 6, z: 2 }]), width: 3.2 };
  const samples = sampleRoad(road);
  const dashes = buildRoadCenterlineDashes(road, samples);
  const total = samples.at(-1).distance;
  const cycle = ROAD_CENTERLINE_DASH_LENGTH + ROAD_CENTERLINE_GAP_LENGTH;
  assert.ok(dashes.length > 5);
  for (const [index, dash] of dashes.entries()) {
    close(dash[0].distance, index * cycle);
    close(dash.at(-1).distance, Math.min(index * cycle + ROAD_CENTERLINE_DASH_LENGTH, total));
    let measuredLength = 0;
    for (let i = 1; i < dash.length; i++) {
      measuredLength += Math.hypot(dash[i].center.x - dash[i - 1].center.x, dash[i].center.z - dash[i - 1].center.z);
    }
    close(measuredLength, dash.at(-1).distance - dash[0].distance);
    for (const sample of dash) {
      close(Math.hypot(sample.tangent.x, sample.tangent.z), 1);
      close(sample.center.x, (sample.left.x + sample.right.x) / 2);
      close(sample.center.z, (sample.left.z + sample.right.z) / 2);
    }
    if (index) close(dash[0].distance - dashes[index - 1].at(-1).distance, ROAD_CENTERLINE_GAP_LENGTH);
  }
  assert.ok(dashes.some((dash) => dash.some((sample) => Math.hypot(sample.center.x, sample.center.z) < 1)),
    "the markings continue onto the curved middle of the road");
});

test("dash clipping remains regular when curve sampling skips every dash boundary", () => {
  const road = { ...straight(), width: 3.2 };
  const dense = sampleRoad(road);
  const sparse = dense.filter((_, index) => index % 7 === 0 || index === dense.length - 1);
  const dashes = buildRoadCenterlineDashes(road, sparse);
  const cycle = ROAD_CENTERLINE_DASH_LENGTH + ROAD_CENTERLINE_GAP_LENGTH;
  for (const [index, dash] of dashes.entries()) {
    close(dash[0].center.x, -5 + index * cycle);
    close(dash.at(-1).center.x, Math.min(5, -5 + index * cycle + ROAD_CENTERLINE_DASH_LENGTH));
    assert.ok(dash.every((sample) => sample.center.z === 0));
  }
  close(dashes.at(-1).at(-1).center.x, 5);
});

await RAPIER.init();

function curbWorld(road) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  body.userData = { type: "parking-structure", part: "road-curb" };
  for (const curb of buildRoadCurbColliders(road)) {
    const desc = RAPIER.ColliderDesc.cuboid(...curb.halfExtents)
      .setTranslation(...curb.position)
      .setRotation({ x: 0, y: Math.sin(curb.rotationY / 2), z: 0, w: Math.cos(curb.rotationY / 2) })
      .setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    world.createCollider(desc, body);
  }
  world.step();
  return world;
}

test("both sides and every curved seam block a lateral ray, while endpoints stay open", () => {
  const road = shape([{ x: -6, z: -2 }, { x: -2, z: -1 }, { x: 2, z: 1 }, { x: 6, z: 2 }]);
  const world = curbWorld(road);
  try {
    for (const sample of sampleRoad(road).slice(2, -2)) {
      for (const side of [-1, 1]) {
        const nx = -sample.tangent.z * side;
        const nz = sample.tangent.x * side;
        const ray = new RAPIER.Ray({ x: sample.center.x + nx * 2.5, y: 0.25, z: sample.center.z + nz * 2.5 },
          { x: -nx, y: 0, z: -nz });
        const hit = world.castRay(ray, 2.5, true);
        assert.ok(hit, `lateral gap at distance ${sample.distance}, side ${side}`);
      }
    }
    for (const [sample, direction] of [[sampleRoad(road)[0], 1], [sampleRoad(road).at(-1), -1]]) {
      const ray = new RAPIER.Ray({ x: sample.center.x - sample.tangent.x * direction,
        y: 0.25, z: sample.center.z - sample.tangent.z * direction },
      { x: sample.tangent.x * direction, y: 0, z: sample.tangent.z * direction });
      assert.equal(world.castRay(ray, 2, true), null, "lane opening is not capped");
    }
  } finally { world.free(); }
});

test("kinematic vehicles receive curb contacts and the game's rollback prevents side entry at low speed", () => {
  for (const side of [-1, 1]) {
    const world = curbWorld(straight());
    const queue = new RAPIER.EventQueue(true);
    try {
      const car = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.45, side * 3));
      const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.28, 0.5)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), car);
      let position = side * 3;
      let stopped = false;
      for (let i = 0; i < 70; i++) {
        const previous = position;
        if (!stopped) position -= side * 0.02;
        car.setNextKinematicTranslation({ x: 0, y: 0.45, z: position });
        world.step(queue);
        queue.drainCollisionEvents((a, b, started) => {
          if (!started || (a !== collider.handle && b !== collider.handle)) return;
          const other = world.getCollider(a === collider.handle ? b : a);
          assert.equal(other.parent().userData.type, "parking-structure");
          // GameCar restores lastValidPos and zeros speed for parking-structure contacts, even below damage speed.
          position = previous;
          stopped = true;
        });
      }
      assert.ok(stopped, "a kinematic/fixed collision event was delivered");
      assert.ok(Math.abs(position) > 2.1, "the vehicle remains outside the curb rather than entering the lane");
    } finally { queue.free(); world.free(); }
  }
});

test("holding the accelerator against a curb cannot creep a kinematic vehicle through it", () => {
  const world = curbWorld(straight());
  const queue = new RAPIER.EventQueue(true);
  try {
    const car = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.45, 3));
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.28, 0.5)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), car);
    let position = 3;
    let speed = 0;
    let contacts = 0;
    for (let frame = 0; frame < 1800; frame++) {
      const previous = position;
      speed = Math.min(0.3, speed + 0.003);
      if (speed >= 0.01) position -= speed * 0.35;
      car.setNextKinematicTranslation({ x: 0, y: 0.45, z: position });
      world.step(queue);
      queue.drainCollisionEvents((a, b, started) => {
        if (started && (a === collider.handle || b === collider.handle)) {
          position = previous;
          speed = 0;
          contacts++;
        }
      });
      assert.ok(position > 2.1, `vehicle crossed the curb at frame ${frame}`);
    }
    assert.ok(contacts > 30, "the test repeatedly retries and rolls back, instead of stopping the input");
  } finally { queue.free(); world.free(); }
});
