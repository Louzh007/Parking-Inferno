import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

async function load(name) {
  const result = await build({ entryPoints: [`src/config/${name}.ts`], bundle: true,
    format: "esm", platform: "node", write: false });
  return import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
}

const { createRoofDrop, startRoofDrop, advanceRoofDrop, roofDropZones } = await load("roofDrop");
const { GAME_LEVELS } = await load("gameLevels");
const { roofBarriers } = await load("roofLayout");
const { wallZones } = await load("drivingChallenges");
const { hitsBarrier } = await load("parkingCollision");
const { VEHICLES } = await load("vehicles");
const level = GAME_LEVELS.find(l => l.theme === "roof");
const [x,, z] = level.bonusStarPos;
const star = { x, y: 0, z, yaw: Math.PI / 2 };
const edge = (level.boundary.size - level.boundary.thickness) / 2;
const original = [...roofBarriers, ...wallZones(level)];
const landed = [...original, ...roofDropZones];

test("the roof walls wait for pickup, warn for half a second and land only once", () => {
  const drop = createRoofDrop();
  const tick = dt => advanceRoofDrop(drop, dt, star, VEHICLES[0].footprint);
  assert.equal(tick(2), null);
  assert.deepEqual(drop, { elapsed: -1, bottom: 4, landed: false });
  assert.equal(startRoofDrop(drop), true);
  assert.equal(tick(.5), null);
  assert.equal(drop.bottom, 4);
  assert.equal(startRoofDrop(drop), false);
  assert.equal(tick(.25), null);
  assert.ok(drop.bottom > 0 && drop.bottom < 4 && !drop.landed);
  assert.equal(tick(.25), "landed");
  assert.equal(drop.bottom, 0);
  assert.equal(drop.landed, true);
  assert.equal(startRoofDrop(drop), false);
  assert.equal(tick(1), null);
  assert.equal(drop.bottom, 0);
  assert.equal(createRoofDrop().elapsed, -1);
});

test("a long frame still checks the swept height and the car's orientation", () => {
  for (const { footprint, label } of VEHICLES) {
    for (const [yaw, y, expected] of [[Math.PI/2, 1.5, "crushed"], [0, 0, "landed"]]) {
      const drop = createRoofDrop();
      startRoofDrop(drop);
      const pose = { x, y, z: z - .6, yaw };
      assert.equal(advanceRoofDrop(drop, 1.1, pose, footprint), expected, label);
    }
  }
});

test("either falling wall can catch a bumper, but moving clear during the warning is safe", () => {
  for (const { footprint, label } of VEHICLES) {
    for (const offset of [-.6, 1.3]) {
      const exposed = { ...star, z: z + offset };
      for (const escape of [false, true]) {
        const drop = createRoofDrop();
        startRoofDrop(drop);
        assert.equal(advanceRoofDrop(drop, .5, exposed, footprint), null);
        const player = escape ? star : exposed;
        let event = null;
        for (let i = 0; i < 31 && !event; i++) {
          event = advanceRoofDrop(drop, 1/60, player, footprint);
        }
        assert.equal(event, escape ? "landed" : "crushed", label);
      }
    }
  }
});

test("all vehicles can turn out in four moves and drive around to the roof entrance", () => {
  assert.deepEqual(roofDropZones, [[4.7, 8.4, -5.35, -5.05, 1.1], [4.7, 8.4, -1.05, -.75, 1.1]]);
  for (const { footprint, wheelbase, label } of VEHICLES) {
    const p = { ...star };
    const check = () => assert.ok(!hitsBarrier(p.x, p.z, p.yaw, footprint, edge, landed),
      `${label} at (${p.x}, ${p.z}), yaw ${p.yaw}`);
    check();
    for (const offset of [-.6, 1.3]) {
      assert.ok(!hitsBarrier(x, z + offset, p.yaw, footprint, edge, original), label);
      assert.ok(hitsBarrier(x, z + offset, p.yaw, footprint, edge, landed), label);
    }

    // Match GameCar's turn-center rotation for slow full-lock steps, stopping to change steering.
    const radius = wheelbase / Math.tan(.52);
    function turn(direction, degrees) {
      const angle = degrees * Math.PI / 180 - p.yaw;
      const steps = Math.ceil(Math.abs(angle) * radius / .02);
      const delta = angle / steps;
      const r = direction * Math.sign(angle) * radius;
      for (let i = 0; i < steps; i++) {
        p.x += r * (Math.sin(p.yaw) - Math.sin(p.yaw - delta));
        p.z += r * (Math.cos(p.yaw) - Math.cos(p.yaw - delta));
        p.yaw += delta;
        check();
      }
    }
    function straight(distance) {
      assert.ok(distance > 0);
      const steps = Math.ceil(distance / .02);
      for (let i = 0; i < steps; i++) {
        p.x += distance / steps * Math.cos(p.yaw);
        p.z -= distance / steps * Math.sin(p.yaw);
        check();
      }
    }

    // Reverse left, drive right, repeat, then stay on right lock through the open end.
    turn(-1, 75);
    turn(1, 49);
    turn(-1, 43);
    turn(1, 0);
    turn(1, -90);
    assert.ok(p.x > 8.4 + footprint.halfWidth);
    straight(7.5 - radius - p.z);
    turn(1, -180);
    straight(p.x - level.initialPos[0] - radius);
    turn(1, -270);
    straight(p.z - radius);
    turn(1, -360);
    straight(-3 - p.x);
    assert.ok(Math.abs(p.z) < .05 && Math.cos(p.yaw) > .999);
  }
});
