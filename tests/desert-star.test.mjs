import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

async function load(name) {
  const result = await build({ entryPoints: [`src/config/${name}.ts`], bundle: true,
    format: "esm", platform: "node", write: false });
  return import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
}

const { advanceDesertStar, createDesertStar } = await load("desertStar");
const { GAME_LEVELS } = await load("gameLevels");
const { VEHICLES } = await load("vehicles");
const level = GAME_LEVELS.find(l => l.theme === "desert");
const car = VEHICLES.find(v => v.id === level.initialVehicle.modelId).footprint;
const stops = [[9.6, -9.8], [-8.8, -9.8], [-6.75, 5.42]];

function atRest(star, leg) {
  assert.equal(star.leg, leg);
  assert.deepEqual([star.x, star.z], stops[leg]);
  assert.equal(star.flying, false);
  assert.equal(star.lift, 0);
}

test("desert star waits for two separate approaches and stays at the final pickup until retry", () => {
  const star = createDesertStar(level.bonusStarPos);
  for (const leg of [0, 1]) {
    const [x, z] = stops[leg];
    const yaw = leg ? Math.PI : 0;
    const nearby = d => ({ x: x - (d + car.centerX) * Math.cos(yaw), z, yaw });
    for (let i = 0; i < 180; i++) advanceDesertStar(star, nearby(3.6), car, 1/30);
    atRest(star, leg);
    advanceDesertStar(star, nearby(3.4), car, 1/30);
    assert.ok(star.flying && star.lift > 0);
    assert.equal(star.leg, leg);
    const paused = { ...star };
    advanceDesertStar(star, nearby(3.4), car, 0);
    assert.deepEqual(star, paused);
    for (let i = 0; i < 180; i++) advanceDesertStar(star, nearby(3.4), car, 1/30);
    atRest(star, leg + 1);
  }
  for (let i = 0; i < 180; i++) advanceDesertStar(star, { x: -6.75, z: 5.42, yaw: 0 }, car, 1/30);
  atRest(star, 2);
  atRest(createDesertStar(level.bonusStarPos), 0);
});

// Shortest distance from the crystal centre to the oriented vehicle footprint.
function clearance(star, player, footprint) {
  const dx = star.x - player.x, dz = star.z - player.z;
  const c = Math.cos(player.yaw), s = Math.sin(player.yaw);
  return Math.hypot(
    Math.max(0, Math.abs(dx*c - dz*s - footprint.centerX) - footprint.halfLength),
    Math.max(0, Math.abs(dx*s + dz*c) - footprint.halfWidth),
  );
}

const approaches = {
  "head-on": [
    t => ({ x: Math.min(9.5, 5 + 4*t), z: -9.8, yaw: 0 }),
    t => ({ x: -8.8, z: Math.max(-9.8, -6 - 4*t), yaw: Math.PI/2 }),
  ],
  "from the side": [
    t => ({ x: 7.1, z: Math.max(-9.8, -6 - 4*t), yaw: Math.PI/2 }),
    t => ({ x: Math.max(-8.8, -5 - 4*t), z: -7.25, yaw: Math.PI }),
  ],
  "at speed by the perimeter": [
    t => ({ x: 8.2, z: Math.max(-9.8, -6 - 6*t), yaw: Math.PI/2 }),
    t => ({ x: Math.max(-9.9, -5 - 6.5*t), z: -7.5, yaw: Math.PI }),
  ],
};

for (const [direction, drives] of Object.entries(approaches)) {
  test(`desert star clears a moving player approaching ${direction} on both legs`, () => {
    for (const { footprint } of VEHICLES) for (const fps of [20, 60]) {
      const star = createDesertStar(level.bonusStarPos);
      for (const [leg, drive] of drives.entries()) {
        for (let i = 0; i <= 6*fps && star.leg === leg; i++) {
          const player = drive(i/fps);
          advanceDesertStar(star, player, footprint, 1/fps);
          assert.ok(clearance(star, player, footprint) > .374, `overlap at leg ${leg}, frame ${i}, ${fps}fps`);
          assert.ok(Math.max(Math.abs(star.x), Math.abs(star.z)) + .374 < level.boundary.size / 2);
        }
        atRest(star, leg + 1);
      }
    }
  });
}
