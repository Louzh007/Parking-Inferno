import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

async function load(name) {
  const result = await build({ entryPoints: [`src/config/${name}.ts`], bundle: true,
    format: "esm", platform: "node", write: false });
  return import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
}

const { rivalPose, AISLE_Z, ENTRY_X, RIVAL_HALF_LENGTH, RIVAL_HALF_WIDTH } = await load("garageRivalRoute");
const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("gameLevels");
const { garageBarriers } = await load("northernLots");
const { wallZones } = await load("drivingChallenges");
const { hitsBarrier } = await load("parkingCollision");
const level = GAME_LEVELS.find(l => l.theme === "garage");
const obstacles = [...garageBarriers, ...wallZones(level)];
for (const spot of expandParkingLayoutToSpots(level)) {
  if (level.targetSpots.includes(spot.id)) continue;
  const [x,,z] = spot.position;
  let w = (spot.spotWidth ?? level.spotWidth) / 2, d = spot.spotDepth / 2;
  if (Math.abs(Math.sin(spot.rotation[1])) > .5) [w, d] = [d, w];
  obstacles.push([x-w, x+w, z-d, z+d]);
}

for (const side of [-1, 1]) {
  test(`garage rival from side ${side} clears the occupied bays and reaches the aisle at 10 s`, () => {
    // Require clearance even if the parked cars fill their entire marked bays.
    const footprint = { centerX: 0, halfLength: RIVAL_HALF_LENGTH + .08, halfWidth: RIVAL_HALF_WIDTH + .08 };
    const start = rivalPose(side, 0), end = rivalPose(side, 10);
    assert.deepEqual(rivalPose(side, -1), start);
    assert.equal(Math.sign(start.z), side);
    assert.equal(end.yaw, 0);
    assert.equal(end.z, AISLE_Z);
    assert.ok(end.x + RIVAL_HALF_LENGTH >= ENTRY_X);
    assert.ok(end.x + RIVAL_HALF_LENGTH - ENTRY_X < 1e-9);
    for (let i = 0; i <= 1000; i++) {
      const { x, z, yaw } = rivalPose(side, i / 100);
      assert.ok(!hitsBarrier(x, z, yaw, footprint, Infinity, obstacles), `blocked at ${i/100}s`);
      if (i < 1000 && Math.abs(z - AISLE_Z) <= .64) {
        assert.ok(x + RIVAL_HALF_LENGTH * Math.cos(yaw) < ENTRY_X);
      }
    }
  });

  test(`garage rival from side ${side} drives 1.5 lengths beyond the line and stays parked`, () => {
    const footprint = { centerX: 0, halfLength: RIVAL_HALF_LENGTH + .08, halfWidth: RIVAL_HALF_WIDTH + .08 };
    const entry = rivalPose(side, 10);
    let prev = entry;
    for (let i = 1; i <= 500; i++) {
      const pose = rivalPose(side, 10 + i / 100);
      assert.equal(pose.z, AISLE_Z);
      assert.equal(pose.yaw, 0);
      assert.equal(pose.turn, 0);
      assert.ok(pose.x >= prev.x && pose.x - prev.x < .03);
      assert.ok(!hitsBarrier(pose.x, pose.z, pose.yaw, footprint, Infinity, obstacles));
      prev = pose;
    }
    assert.ok(Math.abs(prev.x - entry.x - 3 * RIVAL_HALF_LENGTH) < 1e-9);
    assert.deepEqual(rivalPose(side, 60), prev);
  });

  test(`garage rival from side ${side} slows and signals before both turns`, () => {
    let prev = rivalPose(side, 0), signaledAt, bends = 0, turning = false;
    for (let i = 1; i <= 1000; i++) {
      const t = i / 100, pose = rivalPose(side, t);
      const { x, z, yaw, turn } = pose;
      const speed = Math.hypot(x - prev.x, z - prev.z) * 100;
      assert.ok(speed > 1.4 && speed < 2.3);
      if (turn && !prev.turn) signaledAt = t;
      const rotating = Math.abs(yaw - prev.yaw) > 1e-8;
      if (rotating) {
        assert.equal(prev.turn, -side);
        assert.equal(Math.sign(yaw - prev.yaw), -side);
        assert.ok(speed < 1.55);
        if (!turning) {
          bends++;
          assert.ok(Math.abs(t - signaledAt - .5) < .02);
        }
      }
      turning = rotating;
      prev = pose;
    }
    assert.equal(bends, 2);
    assert.equal(prev.turn, 0);
  });
}

const { createGarageRace, advanceGarageRace, touchesRival } = await load("garageRace");
const { VEHICLES } = await load("vehicles");
const playerCar = VEHICLES.find(v => v.id === level.initialVehicle.modelId).footprint;
const spawn = { x: 0, z: 8, yaw: Math.PI };
const star = { x: 0, z: -6.5, yaw: 0 };

test("the rival starts opposite at 65 seconds, wins at 55 and keeps driving until parked", () => {
  for (const [player, opposite, side] of [[spawn, star, -1], [star, spawn, 1]]) {
    const race = createGarageRace();
    const tick = (p, time) => advanceGarageRace(race, p, playerCar, time, .1);
    tick(opposite, 66);
    assert.equal(race.pose, null);
    tick(player, 65);
    assert.deepEqual(race.pose, rivalPose(side, 0));
    // Cross halves behind the rival without parking in its path.
    const clear = { ...opposite, x: 6 };
    for (let i = 1; i <= 99; i++) tick(clear, 65 - i / 10);
    assert.equal(race.winner, null);
    assert.equal(race.side, side);
    tick(clear, 55);
    assert.equal(race.winner, "rival");
    assert.deepEqual(race.pose, rivalPose(side, 10));
    const latePlayer = { x:-4.8, z:AISLE_Z, yaw:0 };
    for (let i = 1; i <= 50; i++) {
      // The player enters behind the rival while it is still coasting.
      tick(i < 22 ? clear : latePlayer, 55 - i / 10);
      assert.equal(race.winner, "rival");
      assert.ok(Math.abs(race.pose.x - rivalPose(side, 10 + i / 10).x) < 1e-9);
    }
    const parked = rivalPose(side, 15);
    assert.deepEqual(race.pose, parked);
    assert.ok(race.braking);
    tick(latePlayer, 49.9);
    assert.equal(race.winner, "rival");
    assert.deepEqual(race.pose, parked);
  }
});

test("either bumper earns entry once, including before the rival spawns", () => {
  for (const {footprint: car} of VEHICLES) for (const yaw of [0, Math.PI]) {
    const race = createGarageRace();
    const bumper = car.halfLength + Math.cos(yaw) * car.centerX;
    const x = ENTRY_X - bumper;
    for (const pose of [{x:x-.02,z:AISLE_Z,yaw}, {x:x+.1,z:2,yaw}, {x:-6.35,z:AISLE_Z,yaw:Math.PI/2}]) {
      advanceGarageRace(race, pose, car, 75, .016);
      assert.equal(race.winner, null);
    }
    advanceGarageRace(race, {x:x+.02,z:AISLE_Z,yaw}, car, 70, .016);
    assert.equal(race.winner, "player");
    assert.equal(race.pose, null);
    advanceGarageRace(race, spawn, car, 65, .016);
    assert.equal(race.winner, "player");
    assert.deepEqual(race.pose, rivalPose(-1, 0));
  }
});

test("a stopped player delays the rival without contact and can let it resume", () => {
  const race = createGarageRace();
  const blocker = {x:-6.35,z:1.35,yaw:Math.PI/2};
  let horns = 0;
  for (let i=0; i<300; i++) {
    if (advanceGarageRace(race, blocker, playerCar, 65-i*.05, .05)) horns++;
    assert.ok(!touchesRival(blocker, playerCar, race.pose));
  }
  assert.equal(race.winner, null);
  assert.ok(race.braking && horns > 0 && horns <= 3);
  assert.ok(touchesRival({...blocker,z:1}, playerCar, race.pose));
  for (let i=0;i<100;i++) advanceGarageRace(race, spawn, playerCar, 50-i*.05, .05);
  assert.equal(race.winner, "rival");
});

const firstIn = { x:-4.8, z:AISLE_Z, yaw:0 };
function checkHalfLengthStop(race) {
  assert.equal(race.winner, "player");
  assert.ok(race.braking);
  assert.ok(Math.abs(race.pose.x - ENTRY_X) < 1e-9);
  assert.equal(race.pose.z, AISLE_Z);
  assert.equal(race.pose.yaw, 0);
}

test("the rival still starts at 65 after an early player win and parks half a car into the aisle", () => {
  for (const [player, side] of [[spawn, -1], [star, 1]]) {
    const race = createGarageRace();
    advanceGarageRace(race, firstIn, playerCar, 70, .1);
    advanceGarageRace(race, player, playerCar, 66, .1);
    assert.equal(race.pose, null);
    advanceGarageRace(race, player, playerCar, 65, .1);
    assert.deepEqual(race.pose, rivalPose(side, 0));
    for (let i=1;i<=115;i++) {
      advanceGarageRace(race, player, playerCar, 65-i*.1, .1);
      assert.equal(race.winner, "player");
      if (i === 100) assert.ok(Math.abs(race.pose.x + RIVAL_HALF_LENGTH - ENTRY_X) < 1e-9);
      if (i >= 100) assert.ok(race.pose.x <= ENTRY_X + 1e-9);
    }
    checkHalfLengthStop(race);
    const parked = race.pose;
    for (let i=116;i<=150;i++) advanceGarageRace(race, player, playerCar, 65-i*.1, .1);
    assert.deepEqual(race.pose, parked);
  }
});

test("after a mid-race player win the rival keeps moving, yields and resumes when clear", () => {
  const race = createGarageRace();
  for (let i=0;i<50;i++) advanceGarageRace(race, spawn, playerCar, 65-i*.1, .1);
  const initial = race.progress;
  for (let i=0;i<100;i++) {
    advanceGarageRace(race, firstIn, playerCar, 60-i*.1, .1);
    assert.equal(race.winner, "player");
    assert.ok(!touchesRival(firstIn, playerCar, race.pose));
  }
  assert.ok(race.progress > initial);
  const stopped = race.pose;
  advanceGarageRace(race, firstIn, playerCar, 50, .1);
  assert.deepEqual(race.pose, stopped);
  assert.equal(race.winner, "player");
  assert.ok(race.braking);
  for (let i=1;i<=100;i++) advanceGarageRace(race, spawn, playerCar, 50-i*.1, .1);
  checkHalfLengthStop(race);
  assert.equal(createGarageRace().winner, null);
});
