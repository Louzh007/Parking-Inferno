import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { build } from "esbuild";

async function load(name) {
  const result = await build({ entryPoints: [`src/config/${name}.ts`], bundle: true,
    format: "esm", platform: "node", write: false });
  return import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
}

const { createCoastTraffic, advanceCoastTraffic, touchesCoastCar } = await load("coastTraffic");
const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("gameLevels");
const { hitsBarrier } = await load("parkingCollision");
const { VEHICLES } = await load("vehicles");
const level = GAME_LEVELS.find(l => l.theme === "coast");
const playerCar = VEHICLES.find(v => v.id === level.initialVehicle.modelId).footprint;
const clear = { x: 0, z: 0, yaw: 0 };
const approach = { x: 5.4, z: 6.9, yaw: 0 };
const tick = (traffic, player = clear, dt = .05) => advanceCoastTraffic(traffic, player, playerCar, dt);

// Match ParkingLevel's model cycle and scale, including the short side bays.
const { models } = JSON.parse(await readFile("public/models/parked-cars/manifest.json", "utf8"));
const cycle = ["sedan", "suv", "hatchback", "wagon", "compact", "minivan", "sport", "offroad", "coupe", "pickup"];
const spots = expandParkingLayoutToSpots(level).map((spot, index) => {
  const { width, length } = models.find(m => m.id === cycle[index % cycle.length]).dimensions;
  const scale = Math.min(.5, .94 * (spot.spotWidth ?? level.spotWidth) / width, .94 * spot.spotDepth / length);
  const [x,,z] = spot.position;
  return {
    id: spot.id, pose: { x, z, yaw: spot.rotation[1] + Math.PI / 2 },
    footprint: { centerX: 0, halfWidth: width * scale / 2, halfLength: length * scale / 2 },
  };
});
const unoccupied = new Set([...level.targetSpots, ...level.silentEmptySpots, "E-1", "P-12"]);
const parked = spots.filter(s => !unoccupied.has(s.id));
const edge = (level.boundary.size - level.boundary.thickness) / 2;
const barriers = level.facilities.map(({position: [x,,z], width, depth}) =>
  [x - width/2, x + width/2, z - depth/2, z + depth/2]);

test("coast departures wait for the star approach, then signal before moving", () => {
  const traffic = createCoastTraffic();
  const { lead, follow } = traffic;
  for (const [car, id] of [[lead, "E-1"], [follow, "P-12"]]) {
    const { pose, footprint } = spots.find(s => s.id === id);
    assert.ok(Math.hypot(car.pose.x - pose.x, car.pose.z - pose.z) < .001);
    assert.ok(Math.cos(car.pose.yaw - pose.yaw) > .999);
    assert.ok(Math.abs(car.footprint.halfLength - footprint.halfLength) < .001);
    assert.ok(Math.abs(car.footprint.halfWidth - footprint.halfWidth) < .001);
    assert.ok(touchesCoastCar(pose, playerCar, car));
  }
  const start = structuredClone(traffic);
  for (let i = 0; i < 200; i++) tick(traffic, { x: 6.5, z: 1.57, yaw: Math.PI });
  assert.equal(traffic.started, false);
  assert.deepEqual(lead.pose, start.lead.pose);
  assert.deepEqual(follow.pose, start.follow.pose);
  tick(traffic, approach);
  assert.ok(traffic.started && lead.reverse);
  for (let i = 1; i < 16; i++) tick(traffic);
  assert.deepEqual(lead.pose, start.lead.pose);
  let signalTime = 0;
  for (let i = 0; i < 160; i++) {
    tick(traffic);
    if (follow.pose.z < start.follow.pose.z - .001) break;
    if (follow.turn) signalTime += .05;
  }
  assert.ok(lead.pose.x < start.lead.pose.x && lead.pose.z < start.lead.pose.z);
  assert.ok(follow.pose.z < start.follow.pose.z && signalTime >= .75);
  assert.deepEqual(createCoastTraffic(), start);
});

test("either bumper triggers early enough for a stopped player to let both cars pass", () => {
  for (const [x, yaw] of [[4, 0], [4.2, Math.PI]]) {
    const traffic = createCoastTraffic();
    const player = { x, z: 6.9, yaw };
    tick(traffic, { ...player, x: x - .5 });
    assert.equal(traffic.started, false);
    tick(traffic, player);
    assert.ok(traffic.started);
    for (let i = 0; i < 300; i++) {
      assert.equal(tick(traffic, player), false);
      assert.ok(!touchesCoastCar(player, playerCar, traffic.lead));
      assert.ok(!touchesCoastCar(player, playerCar, traffic.follow));
    }
    assert.ok(traffic.lead.pose.z < 0 && traffic.follow.pose.z < 0);
  }
});

test("both coast routes clear every occupied car, the divider, perimeter and each other", () => {
  const traffic = createCoastTraffic();
  const { lead, follow } = traffic;
  tick(traffic, approach);
  for (let i = 0; i <= 1500; i++) {
    tick(traffic, clear, .01);
    assert.ok(!touchesCoastCar(lead.pose, lead.footprint, follow), `cars overlap at ${i/100}s`);
    for (const car of [lead, follow]) {
      const { x, z, yaw } = car.pose;
      assert.ok(!hitsBarrier(x, z, yaw, car.footprint, edge, barriers), `fence at ${i/100}s`);
      for (const spot of parked) {
        assert.ok(!touchesCoastCar(spot.pose, spot.footprint, car, .02), `${spot.id} at ${i/100}s`);
      }
    }
  }
  assert.ok(lead.pose.z < 0 && follow.pose.z < 0);
  const end = structuredClone([lead.pose, follow.pose]);
  for (let i = 0; i < 100; i++) tick(traffic, approach);
  assert.deepEqual([lead.pose, follow.pose], end);
});

test("a blocked reversing car holds the second car back until the player clears the lane", () => {
  const traffic = createCoastTraffic();
  const { lead, follow } = traffic;
  const blocker = { x: 7.4, z: 4.9, yaw: Math.PI / 2 };
  const bay = { ...follow.pose };
  tick(traffic, approach);
  let horns = 0;
  for (let i = 0; i < 100; i++) {
    if (tick(traffic, blocker, .1)) horns++;
    assert.ok(!touchesCoastCar(blocker, playerCar, lead));
    assert.deepEqual(follow.pose, bay);
  }
  assert.ok(lead.braking && horns > 0 && horns <= 4);
  const stopped = lead.progress;
  tick(traffic, blocker);
  assert.equal(lead.progress, stopped);
  for (let i = 0; i < 300; i++) tick(traffic);
  assert.ok(lead.pose.z < 0 && follow.pose.z < 0);
});

test("the player can enter the gap and the second car waits for them", () => {
  const traffic = createCoastTraffic();
  const { lead, follow } = traffic;
  tick(traffic, approach);
  for (let i = 0; i < 160 && !follow.turn; i++) tick(traffic);
  assert.ok(follow.turn);
  const crossing = { x: 7.2, z: 7.15, yaw: 0 };
  for (let i = 0; i < 100; i++) {
    tick(traffic, crossing);
    assert.ok(!touchesCoastCar(crossing, playerCar, lead));
    assert.ok(!touchesCoastCar(crossing, playerCar, follow));
  }
  assert.ok(follow.braking && follow.pose.z > crossing.z);
  for (let i = 0; i < 100; i++) tick(traffic);
  assert.ok(follow.pose.z < crossing.z);
});
