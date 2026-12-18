import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
// Three and @react-three/rapier can resolve different versions of the physics engine.
const R = createRequire(require.resolve("@react-three/rapier"))("@dimforge/rapier3d-compat");
await R.init();
const bundled = await build({ entryPoints: ["src/components/parking/parkingRadar.ts"],
  bundle: true, packages: "external", platform: "node", format: "cjs", write: false });
const mod = { exports: {} };
new Function("module", "require", bundled.outputFiles[0].text)(mod, require);
const { createParkingScanner, createParkingRadar, nearestParkingHazard } = mod.exports;
const footprint = { centerX: .15, halfLength: 1.17, halfWidth: .5 };

function setup(t, angle = 0) {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  t.after(() => world.free());
  const car = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
    .setRotation({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) }));
  world.createCollider(R.ColliderDesc.cuboid(1.17, .34, .50).setTranslation(.15, .34, 0), car);
  const scan = createParkingScanner(R, footprint);
  const radar = createParkingRadar();
  function box(x, z, dx, dz, height = .5, base = 0) {
    const obstacle = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, base + height / 2, z));
    return world.createCollider(R.ColliderDesc.cuboid(dx, height / 2, dz), obstacle);
  }
  function sample(rearOnly) {
    world.step();
    scan(world, car, radar, rearOnly);
    return radar.distances;
  }
  return { car, radar, box, sample };
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < .002, `expected ${expected}, got ${actual}`);
}

test("parking sweeps exclude the player's hull, trigger zones, overhead roof and ground", t => {
  const { box, sample } = setup(t);
  box(0, 0, 8, 8, .12).parent().userData = { type: "ground" };
  box(1.8, 0, .02, .5).setSensor(true);
  box(0, 0, 6, 6, .2, 2);
  box(-3, 0, .1, .7);
  assert.deepEqual(sample(), Array(8).fill(Infinity));
});

test("front and rear distances start at bumpers, independent of yaw and active gear", t => {
  const { radar, box, sample } = setup(t, Math.PI / 2);
  box(0, -1.72, 1, .1, .14); // low curb
  box(0, 1.64, 1, .02, .05, .50); // gate arm
  const distances = sample();
  near(distances[0], .30);
  near(distances[4], .60);
  assert.equal(nearestParkingHazard(radar, .1).sector, 0);
  assert.equal(nearestParkingHazard(radar, -.1).sector, 4);
  assert.equal(nearestParkingHazard(radar, 0), null);
  sample(true);
  assert.equal(nearestParkingHazard(radar, .1), null);
  near(distances[4], .60);
});

test("narrow posts and diagonal corners map to the driver's right and left", t => {
  const { radar, box, sample } = setup(t);
  box(1.6, .24, .02, .02);
  box(-1.24, -.72, .02, .02);
  const distances = sample();
  near(distances[1], .26);
  near(distances[5], .2 * Math.SQRT2);
  assert.equal(nearestParkingHazard(radar, .07).sector, 1);
  assert.equal(nearestParkingHazard(radar, -.07).sector, 5);
  assert.equal(sample(true)[5], Infinity);
});

test("side warnings sound only when clearance is shrinking", t => {
  const { radar, box, sample, car } = setup(t);
  box(0, .9, .5, .1);
  near(sample()[2], .3);
  assert.equal(nearestParkingHazard(radar, .04), null);
  car.setNextKinematicTranslation({ x: .02, y: 0, z: .1 });
  near(sample()[2], .2);
  assert.equal(nearestParkingHazard(radar, .04).sector, 2);
  car.setNextKinematicTranslation({ x: .04, y: 0, z: .08 });
  near(sample()[2], .22);
  assert.equal(nearestParkingHazard(radar, .04), null);
});

test("a parallel wall remains visible without masking a post in the driving path", t => {
  const { radar, box, sample, car } = setup(t);
  box(0, .8, 5, .1);
  box(2.1, .34, .03, .05);
  sample();
  car.setNextKinematicTranslation({ x: .1, y: 0, z: 0 });
  near(sample()[1], .2 * Math.SQRT2);
  assert.equal(nearestParkingHazard(radar, -.1), null);
  near(nearestParkingHazard(radar, .12).distance, .65);
});
