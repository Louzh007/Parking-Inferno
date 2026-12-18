import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";

// Use one Three.js instance, matching the model loader's instanceof checks.
const require = createRequire(import.meta.url);
const { Box3, BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } = require("three");
async function load(path, localStorage) {
  const result = await build({ entryPoints: [path], bundle: true, packages: "external",
    format: "cjs", platform: "node", write: false, target: "node20" });
  const module = { exports: {} };
  new Function("module", "require", "localStorage", result.outputFiles[0].text)(module, require, localStorage);
  return module.exports;
}

test("outdoor lamps skip clear daylight but keep rainy and low-light illumination", async () => {
  const { outdoorLampsOn } = await load("src/config/drivingEnvironment.ts");
  for (const period of ["day", "dawn", "dusk", "night"]) {
    assert.equal(outdoorLampsOn({ period, rain: false }), period !== "day");
    assert.equal(outdoorLampsOn({ period, rain: true }), true);
  }
});

// District and roof bays are axis-aligned, including the two side rows.
async function lotLayout(index) {
  const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
  const level = GAME_LEVELS[index];
  const spots = expandParkingLayoutToSpots(level);
  const boxes = new Map(spots.map(spot => {
    const size = new Vector3(spot.spotWidth ?? level.spotWidth, 1, spot.spotDepth);
    const matrix = new Matrix4().makeRotationY(spot.rotation[1]).setPosition(...spot.position);
    return [spot.id, new Box3().setFromCenterAndSize(new Vector3(), size).applyMatrix4(matrix)];
  }));
  assert.equal(boxes.size, spots.length);
  const side = level.boundary.size - (level.boundary.thickness ?? .12);
  const lot = new Box3().setFromCenterAndSize(new Vector3(), new Vector3(side, 1, side));
  return { level, boxes, lot };
}

function checkBayClearances(boxes, lot) {
  for (const [id, box] of boxes) {
    assert.ok(lot.containsBox(box), id);
    const interior = box.clone().expandByScalar(-1e-6);
    for (const [otherId, other] of boxes) {
      if (id !== otherId) assert.ok(!interior.intersectsBox(other), `${id} overlaps ${otherId}`);
    }
  }
}

test("district bays stay inside the fence and can share lines without overlapping", async () => {
  const { level, boxes, lot } = await lotLayout(0);
  assert.equal(level.districtLot, true);
  checkBayClearances(boxes, lot);
});

test("district lamp bases clear the mesh fence and its footing", async () => {
  const { level } = await lotLayout(0);
  const { median } = await load("src/config/districtMedian.ts");
  for (const item of level.facilities.filter(item => item.kind === "fence")) {
    assert.equal(item.position[1], median.pavingHeight);
    for (const x of median.lamps) {
      const gap = Math.abs(x - item.position[0]) - item.width/2;
      assert.ok(gap > .15 + .11, `lamp at ${x} intersects a fence post`);
    }
  }
});

test("district median is continuous and the round ends leave the old box corners open", async t => {
  const { median, medianHull } = await load("src/config/districtMedian.ts");
  const R = createRequire(require.resolve("@react-three/rapier"))("@dimforge/rapier3d-compat");
  await R.init();
  const world = new R.World({ x: 0, y: 0, z: 0 });
  t.after(() => world.free());
  const curb = world.createCollider(R.ColliderDesc.convexHull(medianHull()));
  const y = median.height/2;
  for (let x = median.left; x < median.right; x += .05) {
    assert.ok(curb.containsPoint({ x, y, z: median.radius-.01 }));
  }
  const corner = new R.Cuboid(.02, .04, .02);
  const rotation = { x: 0, y: 0, z: 0, w: 1 };
  for (const sign of [-1, 1]) {
    const end = sign === -1 ? median.left : median.right;
    for (const side of [-1, 1]) {
      const touches = z => curb.intersectsShape(corner, { x: end + sign*.35, y, z: side*z }, rotation);
      assert.equal(touches(.51), false);
      assert.equal(touches(.41), true);
    }
    for (let i=0; i<=36; i++) {
      const a = i*Math.PI/36;
      const at = r => ({ x: end + sign*r*Math.sin(a), y, z: r*Math.cos(a) });
      assert.ok(curb.containsPoint(at(median.radius-.005)));
      assert.ok(!curb.containsPoint(at(median.radius+.005)));
    }
  }
});

test("every vehicle starts across the median and fits the single target", async () => {
  const { level, boxes, lot } = await lotLayout(0);
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const { median } = await load("src/config/districtMedian.ts");
  assert.deepEqual(level.targetSpots, ["B-1"]);
  assert.equal(level.emptySpotsCount, 1);
  const target = boxes.get("B-1");
  assert.ok(target && !level.silentEmptySpots.includes("B-1"));
  for (const id of level.silentEmptySpots) assert.ok(boxes.has(id), id);
  for (const { label, footprint } of VEHICLES) {
    const { centerX, halfLength, halfWidth } = footprint;
    const spawn = new Box3()
      .setFromCenterAndSize(new Vector3(centerX, 0, 0), new Vector3(2 * halfLength, 0, 2 * halfWidth))
      .applyMatrix4(new Matrix4().makeRotationY(level.initialRotY).setPosition(...level.initialPos));
    assert.ok(lot.containsBox(spawn), label);
    // 初始车位和车身都在中央绿化带对面，整辆车沿车道横向停放。
    assert.ok(spawn.max.z < -median.radius, label);
    assert.ok(Math.abs(Math.sin(level.initialRotY)) < 1e-6, label);
    assert.ok(!target.intersectsBox(spawn), label);
    for (const [id, box] of boxes) {
      assert.ok(!box.intersectsBox(spawn), `${label} starts inside ${id}`);
    }
    // 竖向车位需要把车身转 90° 后停进 B-1；初始朝向是沿车道横向。
    const parked = new Box3()
      .setFromCenterAndSize(new Vector3(), new Vector3(2 * halfLength, 0, 2 * halfWidth))
      .applyMatrix4(new Matrix4().makeRotationY(Math.PI / 2).setPosition(
        target.getCenter(new Vector3()).x, 0, target.getCenter(new Vector3()).z));
    assert.ok(target.containsBox(parked), label);
    // Reserve a full car length behind the parked position to enter the bay.
    const maneuver = parked.clone();
    maneuver.max.z += 2 * halfLength;
    for (const [id, box] of boxes) {
      if (box === target || level.silentEmptySpots.includes(id)) continue;
      assert.ok(!maneuver.intersectsBox(box), `${label} blocked by ${id}`);
    }
  }
});

test("each campaign level starts with its own valid model and paint", async () => {
  const { GAME_LEVELS } = await load("src/config/gameLevels.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const actual = GAME_LEVELS.map(level => {
    const { modelId, paintId } = level.initialVehicle;
    // Look up exact IDs so a fallback to the first car or paint cannot mask a typo.
    const vehicle = VEHICLES.find(car => car.id === modelId);
    const paint = vehicle?.paints.find(option => option.id === paintId);
    return [level.label, vehicle?.label, paint?.label];
  });
  assert.deepEqual(actual, [
    ["旧城区", "小米 SU7", "森林绿"],
    ["樱花海岸", "小米 SU7", "曜石黑"],
    ["荒漠公路", "小米 SU7 Ultra", "熔岩红"],
    ["地下车库", "小米 YU7", "深海蓝"],
    ["高空作业", "小米 SU7", "曜石黑"],
    ["弗雷尔卓德", "小米 YU7", "云母白"],
    ["远洋甲板", "小米 SU7 Ultra", "钛银"],
  ]);
});

test("campaign levels share one collision penalty and size each wallet by its collision budget", async () => {
  const { GAME_LEVELS } = await load("src/config/gameLevels.ts");
  assert.equal(GAME_LEVELS.length, 7);
  const collisionBudgets = {
    旧城区: 3, 樱花海岸: 3, 荒漠公路: 3, 地下车库: 2,
    高空作业: 2, 弗雷尔卓德: 1, 远洋甲板: 2,
  };
  for (const level of GAME_LEVELS) {
    assert.equal(level.penaltyPerHit, 1000, level.label);
    assert.equal(level.wallet, collisionBudgets[level.label] * 1000, level.label);
    // The HUD draws wallet / penalty as the collision allowance.
    assert.equal(Math.ceil(level.wallet / level.penaltyPerHit), collisionBudgets[level.label], level.label);
  }
});

test("seven campaign layouts have unique bays, marked goals and room for every vehicle", async () => {
  const { GAME_LEVELS, expandParkingLayoutToSpots, isScenicLot } = await load("src/config/gameLevels.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const { wallZones } = await load("src/config/drivingChallenges.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  assert.deepEqual(GAME_LEVELS.map(level => level.districtLot ? "district" : level.theme),
    ["district", "coast", "desert", "garage", "roof", "iceland", "carrier"]);
  for (const [i, level] of GAME_LEVELS.entries()) {
    assert.equal(level.id, i+1);
    assert.ok(isScenicLot(level));
    const spots = expandParkingLayoutToSpots(level);
    const ids = new Set(spots.map(s => s.id));
    assert.equal(ids.size, spots.length);
    const marked = new Set(level.targetSpots);
    assert.equal(marked.size, level.emptySpotsCount);
    for (const id of level.silentEmptySpots ?? []) assert.ok(ids.has(id) && !marked.has(id), id);
    const walls = wallZones(level);
    for (const id of marked) {
      const spot = spots.find(s => s.id === id);
      assert.ok(spot, id);
      const [x,,z] = spot.position;
      const yaw = spot.rotation[1] + Math.PI/2;
      for (const { label, footprint } of VEHICLES) {
        assert.ok(footprint.halfWidth*2 < (spot.spotWidth ?? level.spotWidth), label);
        assert.ok(footprint.halfLength*2 < spot.spotDepth, label);
        assert.ok(!hitsBarrier(x, z, yaw, footprint, Infinity, walls), id);
      }
    }
  }
});

test("roof crane warns, blocks the entrance, then clears the approach to R-1", async () => {
  const { level, boxes, lot } = await lotLayout(4);
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { roofBarriers, siteStripZ, hoistX, craneEvent } = await load("src/config/roofLayout.ts");
  const { wallZones } = await load("src/config/drivingChallenges.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  checkBayClearances(boxes, lot);
  assert.deepEqual(level.targetSpots, ["R-1"]);
  assert.ok(craneEvent(0).warning && !craneEvent(0).zone);
  assert.ok(craneEvent(4).zone && craneEvent(4).warning);
  assert.equal(craneEvent(8).zone, null);
  assert.deepEqual(craneEvent(18), craneEvent(4));
  const edge = (level.boundary.size - level.boundary.thickness) / 2;
  const zones = [...roofBarriers, ...wallZones(level)];
  for (const { footprint, label } of VEHICLES) {
    const blocked = (x, z, yaw=0) => hitsBarrier(x,z,yaw,footprint,edge,zones);
    const [start,,z] = level.initialPos;
    for (let x=start; x<=-3; x+=.05) assert.ok(!blocked(x,z), label);
    for (let i=0; i<140; i++) {
      const { zone } = craneEvent(i/10);
      if (zone) assert.ok(!hitsBarrier(start,z,0,footprint,edge,[zone]), label);
    }
    assert.ok(hitsBarrier(hoistX,z,0,footprint,edge,[craneEvent(4).zone]));
    assert.ok(blocked(0,siteStripZ-1,Math.PI/4), "lift shaft");
    assert.ok(blocked(-5,-9), "cabin");
    assert.ok(blocked(9,-8), "materials");
    assert.ok(blocked(0,edge-.45), "perimeter");
    const target = boxes.get("R-1").getCenter(new Vector3());
    assert.ok(!blocked(target.x,target.z), "target");
  }
});

test("inner hoist warns before crossing the lane, leaving a safe wait between both cranes", async () => {
  const { level, boxes } = await lotLayout(4);
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { innerCraneEvent, innerHoistX, hoistLaneWidth, craneEvent } = await load("src/config/roofLayout.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  assert.equal(level.silentEmptySpots?.length ?? 0, 0);
  assert.equal(boxes.size, 12);
  assert.ok(!level.propObstacles.some(p => p.kind === "dianpingche"));
  assert.ok(innerCraneEvent(6.3).warning && !innerCraneEvent(6.3).zone);
  assert.ok(innerCraneEvent(10).zone && innerCraneEvent(10).warning);
  assert.deepEqual(innerCraneEvent(24), innerCraneEvent(10));
  assert.equal(innerCraneEvent(14).zone, null);
  const right = boxes.get("R-1").min.x, left = boxes.get("TL-3").max.x;
  assert.ok(Math.abs((right+left)/2-innerHoistX) < 1e-6);
  assert.ok(Math.abs(right-left-hoistLaneWidth-.16) < 1e-6);
  const [sx,,sz] = level.bonusStarPos;
  const wall = level.walls[2];
  assert.ok(sx > wall.position[0]+wall.args[0]/2 && sz < -3 && sz > -wall.args[2]/2);
  for (let tick = 0; tick < 140; tick++) {
    const t = tick / 10;
    const active = [craneEvent(t).zone, innerCraneEvent(t).zone].filter(Boolean);
    if (!active.length) continue;
    assert.equal(active.length, 1);
    for (const { footprint, label } of VEHICLES) {
      assert.ok(!hitsBarrier(-3.18,0,0,footprint,Infinity,active),label);
      if (t === 10) {
        // No room to wait on either side of the load in the narrowed aisle.
        for (let x = left+footprint.halfWidth; x <= right-footprint.halfWidth; x+=.02) {
          assert.ok(hitsBarrier(x,0,Math.PI/2,footprint,Infinity,active),label);
        }
        assert.ok(hitsBarrier(innerHoistX,0,0,footprint,Infinity,active),label);
      }
    }
    for (const [x0,x1,z0,z1] of active) {
      const load = new Box3(new Vector3(x0,0,z0), new Vector3(x1,1,z1));
      for (const [id, bay] of boxes) assert.ok(!load.intersectsBox(bay),id);
    }
  }
});

test("both hoists detect a descending load and side contact but allow passage under a raised load", async () => {
  const { createHoists, advanceHoist, hoistLanes, loadHalfWidth } = await load("src/config/roofLayout.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  for (const { footprint } of VEHICLES) for (const [i, x] of hoistLanes.entries()) {
    const hoist = createHoists()[i];
    const contact = (t, carX, z) => advanceHoist(hoist, t + i*6,
      zone => hitsBarrier(carX,z,0,footprint,Infinity,[zone]));
    assert.equal(contact(1, x, -2.5), false);
    assert.ok(hoist.pose.warning);
    assert.equal(contact(2.2, x, -2.5), true);
    const edge = x - loadHalfWidth - footprint.halfLength - footprint.centerX;
    assert.equal(contact(4, edge-.01, 0), false);
    assert.equal(contact(4, edge+.01, 0), true);
    assert.equal(contact(4, x, 2.5), false);
    assert.equal(contact(8, x, 2.5), false);
  }
});

test("roof weather starts clear at night, allows local changes and restores saved preferences", async () => {
  const previous = { period: "day", rain: true };
  let saved = JSON.stringify(previous);
  const { useDrivingEnvironment, enterSceneWeather, getLighting } = await load("src/config/drivingEnvironment.ts", {
    getItem: () => saved,
    setItem: (_, value) => { saved = value; },
  });
  const weather = () => {
    const { period, rain } = useDrivingEnvironment.getState();
    return { period, rain };
  };
  const { setPeriod, setRain } = useDrivingEnvironment.getState();
  const leave = enterSceneWeather("night");
  assert.deepEqual(weather(), { period: "night", rain: false });
  assert.deepEqual(JSON.parse(saved), previous);
  for (const period of ["night", "day", "dusk", "dawn"]) {
    setPeriod(period);
    setRain(false);
    const clear = getLighting(weather(), "roof");
    setRain(true);
    const wet = getLighting(weather(), "roof");
    assert.deepEqual(weather(), { period, rain: true });
    assert.ok(wet.distance < clear.distance && wet.power < clear.power);
    assert.deepEqual(JSON.parse(saved), previous);
  }
  setRain(false);
  leave();
  assert.deepEqual(weather(), previous);
  setPeriod("dusk");
  assert.deepEqual(JSON.parse(saved), { period: "dusk", rain: true });
});

test("environment survives reload and falls back safely when storage is blocked or corrupt", async () => {
  let data = '{"period":"invalid","rain":true}';
  const storage = {
    getItem: () => data,
    setItem: (_, value) => { data = value; },
  };
  const loadStore = async () => (await load("src/config/drivingEnvironment.ts", storage)).useDrivingEnvironment;
  const initial = await loadStore();
  assert.equal(initial.getState().period, "dusk");
  assert.equal(initial.getState().rain, false);
  initial.getState().setPeriod("night");
  initial.getState().setRain(true);
  const restored = await loadStore();
  assert.equal(restored.getState().period, "night");
  assert.equal(restored.getState().rain, true);
  storage.getItem = storage.setItem = () => { throw Error("blocked"); };
  const temporary = await loadStore();
  temporary.getState().setRain(true);
  assert.equal(temporary.getState().rain, true);
  assert.equal(temporary.getState().period, "dusk");
});

test("all four times have distinct skies and rain reduces sun and visibility", async () => {
  const { getLighting } = await load("src/config/drivingEnvironment.ts");
  const skies = new Set();
  for (const period of ["dawn", "day", "dusk", "night"]) {
    const clear = getLighting({ period, rain: false });
    const wet = getLighting({ period, rain: true });
    skies.add(clear.sky);
    assert.ok(wet.power < clear.power && wet.power > 0);
    assert.ok(wet.distance < clear.distance);
    assert.deepEqual(getLighting({ period, rain: false }), clear);
  }
  assert.equal(skies.size, 4);
});

test("rain shelter respects custom rotations, roof height, overlapping roofs and level changes", async () => {
  const { roofMask, updateRainShelter } = await load("src/components/parking/rainShelter.ts");
  const { data, width } = roofMask.value.image;
  const pixel = v => Math.floor((v / 64 + .5) * width);
  const height = (x, z) => data[pixel(z) * width + pixel(x)] * 16 / 255;
  updateRainShelter({
    carports: [{ position: [0, 0, 0], width: 2, depth: 2, height: 2.5 }],
    facilities: [
      { kind: "carport", position: [0, 0, 0], rotationY: Math.PI / 2, width: 6, depth: 2 },
      { kind: "fence", position: [10, 0, 0], width: 8 },
    ],
  });
  assert.ok(Math.abs(height(0, 0) - 2.5) < .05);
  assert.ok(Math.abs(height(0, 3) - 1.5) < .05);
  assert.equal(height(3, 0), 0);
  assert.equal(height(10, 0), 0);
  updateRainShelter({});
  assert.ok(data.every(value => !value));
});

test("lights keep the same beam count while braking, reversing and turning", async () => {
  const { createVehicleLights } = await load("src/components/vehicleLights.ts");
  const scene = new Group();
  for (const name of ["dadeng", "Car_backlight"]) {
    const mesh = new Mesh(new BoxGeometry(.1, .2, .8), new MeshStandardMaterial());
    mesh.material.name = name;
    mesh.position.set(name === "dadeng" ? 1 : -1, .42, 0);
    scene.add(mesh);
  }
  const { beams, update } = createVehicleLights(scene);
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  scene.children[0].material.onBeforeCompile(shader);
  const signals = shader.uniforms.lampSignals.value;
  const keys = { w: false, s: false, a: false, d: false };
  update(keys, 0, false, .01);
  const day = signals.clone();
  update({ ...keys, a: true, s: true }, .1, true, .01);
  assert.ok(signals.x > day.x && signals.y > day.y);
  assert.equal(signals.z, 0);
  assert.equal(signals.w, -1);
  update({ ...keys, a: true, s: true }, -.1, true, .4);
  assert.equal(signals.z, 1);
  assert.equal(signals.w, 0);
  assert.equal(beams.children.filter(light => light.isSpotLight && light.intensity > 0).length, 3);
  update(keys, 0, false, .01);
  assert.deepEqual(signals, day);
});

test("audio mix is clamped, stored separately and survives blocked storage", async () => {
  let saved = '{"music":-1,"effects":3,"classic":"no","muted":true}';
  const storage = {
    getItem: key => key === "parking.audio.v1" ? saved : null,
    setItem: (key, value) => { assert.equal(key, "parking.audio.v1"); saved = value; },
  };
  const loadMix = async () => (await load("src/audio/settings.ts", storage)).useAudioSettings;
  const mix = await loadMix();
  assert.equal(mix.getState().music, 0);
  assert.equal(mix.getState().effects, 1);
  assert.equal("classic" in mix.getState(), false);
  mix.setState({ music: .42 });
  const restored = await loadMix();
  assert.equal(restored.getState().music, .42);
  assert.equal(restored.getState().muted, true);
  assert.equal("classic" in restored.getState(), false);
  storage.setItem = storage.getItem = () => { throw new Error("denied"); };
  const offline = await loadMix();
  offline.setState({ muted: true });
  assert.equal(offline.getState().muted, true);
});

test("cabin rain follows the shelter field and clears outside the roof", async () => {
  const { updateRainShelter, isSheltered } = await load("src/components/parking/rainShelter.ts");
  updateRainShelter({ carports: [{ position: [0, 0, -3.7], width: 7.2, depth: 3.4, height: 2.25 }] });
  assert.equal(isSheltered(0, 0, -3.7), true);
  assert.equal(isSheltered(0, 2.3, -3.7), false);
  assert.equal(isSheltered(0, 0, 0), false);
  updateRainShelter();
  assert.equal(isSheltered(0, 0, -3.7), false);
});

test("vehicle sound events are delivered once and unsubscribe on teardown", async () => {
  const { listenToVehicle, soundEvent } = await load("src/audio/events.ts");
  const events = [];
  const remove = listenToVehicle(event => events.push(event));
  const contact = { type: "contact", speed: .23, surface: "fence" };
  soundEvent(contact);
  remove();
  soundEvent(contact);
  assert.deepEqual(events, [contact]);
});

test("reverse camera warms up for 650 ms and stays live for 8 seconds after leaving R", async () => {
  const { createCameraSwitch } = await load("src/components/parking/cockpitState.ts");
  const update = createCameraSwitch();
  assert.equal(update(false, 0).mode, "home");
  assert.equal(update(true, 100).mode, "loading");
  assert.equal(update(true, 425).progress, .5);
  assert.equal(update(true, 749).mode, "loading");
  assert.equal(update(true, 750).mode, "live");
  assert.equal(update(false, 800).mode, "hold");
  assert.equal(update(false, 8799).mode, "hold");
  assert.equal(update(false, 8800).mode, "home");
});

test("braking, quick taps, gear changes and cabin remounts avoid stale reverse frames", async () => {
  const { createCameraSwitch, drivingReadout } = await load("src/components/parking/cockpitState.ts");
  const update = createCameraSwitch();
  const s = { w: false, s: true };
  assert.equal(drivingReadout(.09, s).gear, "D");
  assert.equal(drivingReadout(0, s).gear, "R");
  assert.equal(drivingReadout(0, { ...s, w: true }).gear, "P");
  assert.equal(drivingReadout(-.09, s).kmh, 14);
  assert.equal(update(true, 50).mode, "loading");
  assert.equal(update(false, 200).mode, "home");
  assert.equal(update(true, 750).mode, "loading");
  assert.equal(update(true, 1400).mode, "live");
  assert.equal(update(false, 1420).mode, "hold");
  assert.equal(update(true, 1550).mode, "live");
  assert.equal(createCameraSwitch()(false, 1600).mode, "home");
});

test("manual 360 view counts eight idle seconds and restarts the clock after reversing", async () => {
  const { createCameraSwitch } = await load("src/components/parking/cockpitState.ts");
  const update = createCameraSwitch();
  assert.equal(update(false, 0, "open").mode, "loading");
  assert.equal(update(false, 650).mode, "hold");
  assert.equal(update(false, 4650).progress, .5);
  assert.equal(update(true, 8649).mode, "live");
  assert.equal(update(true, 19000).mode, "live");
  assert.equal(update(false, 20000).progress, 1);
  assert.equal(update(false, 27999).mode, "hold");
  assert.equal(update(false, 28000).mode, "home");
});

test("close cancels warm-up and prevents reopening until the next R or manual tap", async () => {
  const { createCameraSwitch } = await load("src/components/parking/cockpitState.ts");
  const update = createCameraSwitch();
  assert.equal(update(false, 0, "expand").mode, "map");
  assert.equal(update(false, 25, "close").mode, "home");
  assert.equal(update(true, 100).mode, "loading");
  assert.equal(update(true, 120, "close").mode, "home");
  assert.equal(update(true, 890).mode, "home");
  assert.equal(update(true, 1100, "open").mode, "loading");
  assert.equal(update(true, 1750).mode, "live");
  assert.equal(update(true, 1800, "close").mode, "home");
  assert.equal(update(true, 1900).mode, "home");
  assert.equal(update(false, 2000).mode, "home");
  assert.equal(update(true, 2100).mode, "loading");
});

test("cockpit hit areas match the map and camera cards, dock and close button", async () => {
  const { actionAt } = await load("src/components/parking/cockpitState.ts");
  assert.equal(actionAt("home",500,180),"open");
  assert.equal(actionAt("home",500,367),"open");
  assert.equal(actionAt("home",317,190),"expand");
  // The album card stays decorative: gameplay cannot switch to the classic library.
  assert.equal(actionAt("home",95,185),undefined);
  assert.equal(actionAt("home",95,368),"music");
  assert.equal(actionAt("home",30,34),undefined);
  for (const mode of ["live","hold","loading","map"]) {
    assert.equal(actionAt(mode,72,28),"close");
    assert.equal(actionAt(mode,490,184),undefined);
  }
});

test("steering wheel follows front wheels without moving the column or changing cached geometry", async () => {
  const { createSteeringWheel } = await load("src/components/steeringWheel.ts");
  const { BufferGeometry, Float32BufferAttribute } = require("three");
  for (const [id, center] of [
    ["xiaomi su7-action3", [.545,.612,-.4514]],
    ["su7U2", [.5416,.6488,-.4527]],
    ["xiaomi-yu7", [.18252,.33046,-.18712]],
  ]) {
    const body = new Group();
    body.name = "carbodyParent";
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([
      0,0,0, .01,0,0, 0,.02,0,
      0,.01,.03, .01,0,.04, 0,-.30,0,
    ], 3));
    geometry.setIndex([0,1,2,3,4,5]);
    const mesh = new Mesh(geometry, new MeshStandardMaterial());
    mesh.material.name = "YU7_INT_SW";
    mesh.position.set(...center);
    body.add(mesh);
    const wheel = createSteeringWheel(body,id);
    const pivot = body.getObjectByName("cockpit-steering-wheel");
    assert.deepEqual([...mesh.geometry.index.array],[3,4,5]);
    assert.deepEqual([...pivot.children[0].geometry.index.array],[0,1,2]);
    const up = new Vector3(0,1,0);
    wheel.update(.52,.52,1/60);
    assert.ok(up.clone().applyQuaternion(pivot.quaternion).z < -.76);
    for (let i=0; i<90; i++) wheel.update(-.52,.52,1/60);
    assert.ok(up.clone().applyQuaternion(pivot.quaternion).z > .76);
    for (let i=0; i<60; i++) wheel.update(0,.52,1/60);
    assert.equal(pivot.quaternion.w, 1);
    wheel.dispose();
    assert.equal(mesh.geometry, geometry);
    assert.equal(body.children.length, 1);
    assert.deepEqual([...geometry.index.array], [0,1,2,3,4,5]);
  }
});

test("cockpit steering stays centred, rate limited and consistent across frame rates", async () => {
  const { createWheelMotion } = await load("src/components/steeringWheel.ts");
  const lock = 2*Math.PI/3;
  for (const hz of [30,60,120]) {
    const motion = createWheelMotion();
    const dt = 1/hz;
    let previous = motion(1,dt);
    assert.equal(previous,lock);
    for (let i=1; i<=hz; i++) {
      const next = motion(Math.pow(.9,60*i*dt),dt);
      assert.ok(next <= previous && next >= 0);
      assert.ok(previous-next <= Math.PI*1.8*dt+1e-8);
      previous = next;
    }
    assert.ok(previous < .01);
    for (let i=0; i<hz; i++) previous = motion(0,dt);
    assert.equal(previous,0);
  }
});

test("mobile gear shifter and steering sync match cockpit wheel angle and R/D readout", async () => {
  const { drivingReadout } = await load("src/components/parking/cockpitState.ts");
  const { createSteeringWheel, STEERING_LOCK_DEG } = await load("src/components/steeringWheel.ts");
  const { BufferGeometry, Float32BufferAttribute } = require("three");
  const idle = { w: false, s: false };
  // Selected R immediately engages reverse gear readout even at rest
  assert.equal(drivingReadout(0, idle, 0.25, 0.3, "R").gear, "R");
  assert.equal(drivingReadout(0, idle, 0.25, 0.3, "D").gear, "D");
  assert.equal(drivingReadout(0, { w: true, s: true }, 0.25, 0.3, "R").gear, "R");
  assert.equal(drivingReadout(0, idle, 0.25, 0.3, null).gear, "P");

  // Cockpit steering wheel update returns exact applied radian angle matching ±STEERING_LOCK_DEG
  const body = new Group();
  body.name = "carbodyParent";
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([
    0,0,0, .01,0,0, 0,.02,0,
    0,.01,.03, .01,0,.04, 0,-.30,0,
  ], 3));
  geometry.setIndex([0,1,2,3,4,5]);
  const mesh = new Mesh(geometry, new MeshStandardMaterial());
  mesh.material.name = "YU7_INT_SW";
  mesh.position.set(0.545, 0.612, -0.4514);
  body.add(mesh);
  const wheel = createSteeringWheel(body, "xiaomi su7-action3");
  const leftRad = wheel.update(0.52, 0.52, 1 / 60);
  assert.ok(Math.abs((leftRad * 180) / Math.PI - STEERING_LOCK_DEG) < 1e-6);
  let rightRad = leftRad;
  for (let i = 0; i < 120; i++) rightRad = wheel.update(-0.52, 0.52, 1 / 60);
  assert.ok(Math.abs((rightRad * 180) / Math.PI + STEERING_LOCK_DEG) < 1e-6);
  wheel.dispose();
});

test("desert keeps the four parallel bays and alternates dust gusts with clear driving", async () => {
  const { level, boxes, lot } = await lotLayout(2);
  const { sandGust } = await load("src/config/drivingChallenges.ts");
  checkBayClearances(boxes,lot);
  assert.deepEqual(level.targetSpots, ["A-3"]);
  assert.equal(boxes.size, 12);
  for (const side of ["W","E"]) {
    for (let i=1;i<=4;i++) assert.ok(boxes.has(`${side}-${i}`));
  }
  assert.equal(level.silentEmptySpots?.length ?? 0, 0);
  const size = boxes.get("A-3").getSize(new Vector3());
  assert.ok(size.x > 3 && size.z < 1.4);
  assert.equal(sandGust(0), 0);
  assert.ok(sandGust(4) > 0 && sandGust(4) < sandGust(6));
  assert.equal(sandGust(6), 1);
  for (let t=5.5;t<=8;t+=.1) assert.equal(sandGust(t),1);
  assert.ok(sandGust(10) < sandGust(9));
  assert.equal(sandGust(11), 0);
  assert.equal(sandGust(28), sandGust(6));
});

test("desert light and material variants leave the city defaults intact", async () => {
  const { getLighting } = await load("src/config/drivingEnvironment.ts");
  const dry = { period: "dusk", rain: false };
  const desert = getLighting(dry, "desert");
  assert.notDeepEqual(desert.sun, getLighting(dry).sun);
  assert.ok(getLighting({ ...dry, rain: true }, "desert").distance < desert.distance);
  assert.deepEqual(getLighting(dry, "city"), getLighting(dry));
  const { getParkingAsphaltMaterial } = await load("src/components/parking/parkingAsphalt.ts");
  const sand = getParkingAsphaltMaterial(true);
  const city = getParkingAsphaltMaterial();
  assert.notEqual(sand.customProgramCacheKey(), city.customProgramCacheKey());
  assert.equal(sand.map, city.map);
  assert.equal(sand.normalMap, city.normalMap);
  assert.equal(sand, getParkingAsphaltMaterial(true));
});

test("coast bays meet at 45 degrees with S-3 as the sole target", async () => {
  const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
  const level = GAME_LEVELS[1];
  const row = expandParkingLayoutToSpots(level).filter(s => s.id.startsWith("S-"));
  assert.deepEqual(level.targetSpots, ["S-3"]);
  assert.equal(row.length, 6);
  // Project onto each bay's local transverse axis. World AABBs overlap by design.
  for (const [i, spot] of row.entries()) {
    const yaw = spot.rotation[1];
    assert.equal(yaw, -Math.PI/4);
    if (i) {
      const pitch = (spot.position[0]-row[i-1].position[0]) * Math.cos(yaw);
      assert.ok(Math.abs(pitch-spot.spotWidth) < 1e-6);
    }
  }
});

test("coast thins interior parked cars without removing perimeter cars", async () => {
  const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
  const level = GAME_LEVELS[1];
  const spots = expandParkingLayoutToSpots(level);
  const ids = new Set(spots.map(spot => spot.id));
  const empties = new Set(level.silentEmptySpots ?? []);
  assert.ok(empties.size > 0);
  assert.equal(level.targetSpots[0], "S-3");
  assert.ok(!empties.has("S-3"));
  for (const id of empties) assert.ok(ids.has(id), id);
  // 外圈四排以及中央三排最外侧车辆都必须继续有占位车。
  const perimeter = spots
    .filter(spot => /^[SWEP]-/.test(spot.id) || /^(U|N|M)-(1|10)$/.test(spot.id))
    .map(spot => spot.id);
  for (const id of perimeter) assert.ok(!empties.has(id), id);
  for (const id of ["M-2", "M-3"]) assert.ok(!empties.has(id), id);
  assert.equal(spots.length - empties.size - level.emptySpotsCount, 40);
});

test("coast divider blocks the central shortcuts and leaves the seafront lane open", async () => {
  const { level, boxes } = await lotLayout(1);
  const { wallZones } = await load("src/config/drivingChallenges.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const zones = wallZones(level);
  assert.equal(zones.length, 1);
  const [left, right, back, front] = zones[0];
  const upper = boxes.get("U-1"), lower = boxes.get("N-1");
  assert.ok(Math.abs(left-upper.min.x) < 1e-6);
  assert.ok(Math.abs(right-lower.max.x) < 1e-6);
  assert.ok(back > upper.max.z && front < lower.min.z);
  const gap = upper.min.z - boxes.get("S-3").max.z;
  assert.ok(gap > 2 && gap < 2.1);
  for (const { footprint } of VEHICLES) {
    const blocked = x => hitsBarrier(x, (back+front)/2, Math.PI/2, footprint, Infinity, zones);
    for (let x=left; x<=right; x+=.1) assert.ok(blocked(x));
    assert.ok(!blocked(left-.6) && !blocked(right+.6));
    assert.ok(gap > 2*footprint.halfWidth);
  }
});

test("coast whale embeds its painted skin, weighted skeleton and swimming clip", async () => {
  const glb = await readFile("public/models/coast/blue-whale.glb");
  const asset = JSON.parse(glb.toString("utf8",20,20+glb.readUInt32LE(12)));
  const body = asset.nodes.find(n => n.skin !== undefined);
  const { attributes, material } = asset.meshes[body.mesh].primitives[0];
  assert.ok(attributes.WEIGHTS_0 != null && attributes.JOINTS_0 != null);
  const skin = asset.skins[body.skin];
  for (const name of ["locator4", "locator5", "locator6"]) {
    assert.ok(skin.joints.some(i => asset.nodes[i].name === name), name);
  }
  assert.ok(asset.animations[0].channels.some(c =>
    c.target.path === "rotation" && skin.joints.includes(c.target.node)));
  const texture = asset.materials[material].pbrMetallicRoughness.baseColorTexture.index;
  assert.ok(asset.images[asset.textures[texture].source].bufferView != null);
});

test("whale breaches offshore, banks and returns below the waves before the shot ends", async () => {
  const { breachPose, WHALE_Z, TAKEOFF, APEX, LANDING, BREACH_SECONDS, SPLASH_X } =
    await load("src/config/coastBreach.ts");
  const { getLighting } = await load("src/config/drivingEnvironment.ts");
  assert.ok(WHALE_Z < -40 && Math.abs(WHALE_Z) < getLighting({period:"day",rain:true},"coast").distance);
  const start = breachPose(TAKEOFF), top = breachPose(APEX), end = breachPose(LANDING);
  assert.ok(start.y < 0 && top.y > end.y && top.y > 0);
  assert.ok(start.pitch > top.pitch && top.pitch > 0 && end.pitch < 0);
  assert.ok(start.roll > top.roll && top.roll > end.roll);
  assert.ok(start.stroke < top.stroke && top.stroke < end.stroke);
  assert.ok(Math.abs(end.x-SPLASH_X) < .25);
  assert.ok(breachPose(BREACH_SECONDS).y < -5);
});

test("whale arches before the tail lifts and slows down through water contact", async () => {
  const { breachPose, NOSE_ENTRY, LANDING, TAIL_ENTRY } = await load("src/config/coastBreach.ts");
  const arch = breachPose(2.63);
  assert.ok(arch.pitch < 0 && arch.back < 0 && arch.tail < 0);
  const lift = breachPose(NOSE_ENTRY);
  assert.ok(lift.back > 0 && lift.tail < 0 && lift.flukes < 0);
  const follow = breachPose(LANDING + .1);
  assert.ok(follow.back > 0 && follow.tail > 0 && follow.flukes < 0);
  assert.ok(breachPose(TAIL_ENTRY).flukes > 0);
  const speed = t => (breachPose(t+.01).x - breachPose(t).x) / .01;
  assert.ok(speed(NOSE_ENTRY) > speed(TAIL_ENTRY) && speed(TAIL_ENTRY) > 0);
});

test("coast weather follows the shared day cycle and trees stay outside the drivable lot", async () => {
  const { getLighting } = await load("src/config/drivingEnvironment.ts");
  const { trees } = await load("src/components/parking/coast/treeLayout.ts");
  for (const [x,z] of trees) assert.ok(Math.max(Math.abs(x),Math.abs(z)) > 11.7);
  for (const period of ["dawn","day","dusk","night"]) {
    const clear = getLighting({ period, rain: false }, "coast");
    const wet = getLighting({ period, rain: true }, "coast");
    assert.ok(clear.distance > 60 && wet.distance < clear.distance);
    assert.ok(clear.power > wet.power);
  }
});

test("coast arcs preserve the cropped source aspect and meet without vertical steps", async () => {
  const { makeArcs } = await load("src/components/parking/coast/backdropGeometry.ts");
  const geo = makeArcs();
  const { position: p, uv } = geo.attributes;
  const point = i => new Vector3().fromBufferAttribute(p, i);
  for (let i = 0; i < p.count - 2; i += 2) {
    const a = point(i), b = point(i+2);
    // Consecutive strips at different radii are not connected.
    if (Math.abs(Math.hypot(a.x,a.z) - Math.hypot(b.x,b.z)) > .001) continue;
    const width = Math.hypot(a.x-b.x, a.z-b.z);
    if (width < 1e-5) {
      assert.ok(a.distanceTo(b) < 1e-5);
      assert.equal(uv.getX(i), uv.getX(i+2));
      continue;
    }
    const town = uv.getY(i) > 384/864;
    const pixelsX = 3061 * Math.abs(uv.getX(i)-uv.getX(i+2));
    const pixelsY = 864 * (uv.getY(i+1)-uv.getY(i)) * (town ? 700/480 : 577/384);
    const ratio = (width / pixelsX) / ((p.getY(i+1)-a.y) / pixelsY);
    assert.ok(Math.abs(ratio-1) < .001, 'unequal horizontal and vertical scale');
  }
  geo.dispose();
});

test("deck launch is progress-triggered, with a six second warning and a 22 second cycle", async () => {
  const { flightEvent, deckNotice, deckRoll, deckDrift, launchTriggerZ } = await load("src/config/drivingChallenges.ts");
  assert.equal(flightEvent(null).phase,"idle");
  assert.equal(flightEvent(null).zone,null);
  assert.equal(deckNotice(flightEvent(null),true,18),"");
  assert.match(deckNotice(flightEvent(null),false,12),/避险/);
  assert.ok(launchTriggerZ < 12 && launchTriggerZ > 8);
  for (let i=0;i<6;i++) {
    const f = flightEvent(i);
    assert.equal(f.phase,"warning");
    assert.equal(f.seconds,6-i);
    assert.ok(f.closed && !f.zone);
    assert.match(deckNotice(f,true,1),/^safe/);
    assert.match(deckNotice(f,false,1),/^warning/);
  }
  assert.equal(flightEvent(6).phase,"passing");
  assert.ok(flightEvent(6).z > 18 && flightEvent(9).z < -40);
  assert.ok(flightEvent(9.5).y > 1 && !flightEvent(9.5).zone);
  assert.equal(flightEvent(10).phase,"clear");
  assert.equal(flightEvent(10).seconds,18);
  assert.deepEqual(flightEvent(22),flightEvent(0));
  assert.ok(deckRoll(1)*deckRoll(5) < 0);
  assert.ok(deckDrift(1,.2)*deckDrift(5,.2) < 0);
  assert.equal(Math.abs(deckDrift(1,0)), 0);
});

test("jet wake starts 0.3 seconds after the tail passes each refuge and fades before the next launch", async () => {
  const { flightEvent, flightPeriod, warningSeconds, jetWakeStart, jetWakeStrength } =
    await load("src/config/drivingChallenges.ts");
  const { refuges, parkingZ } = await load("src/config/carrierLayout.ts");
  assert.equal(jetWakeStart(flightEvent(null), 0), null);
  assert.equal(jetWakeStart(flightEvent(warningSeconds - .1), 0), null);
  let previous = 0;
  for (const z of [...refuges, parkingZ, -70]) {
    const crossing = Math.sqrt((42 + 4.24 - z) / 10);
    const at = delta => flightEvent(warningSeconds + crossing + delta);
    assert.equal(jetWakeStart(at(-.01), z), null);
    const start = jetWakeStart(at(.08), z);
    assert.ok(start > previous && Math.abs(start - crossing - .3) < 1e-6);
    assert.equal(jetWakeStrength(at(.29).travel - start), 0);
    assert.ok(jetWakeStrength(at(.36).travel - start) > 0);
    assert.equal(jetWakeStart(at(flightPeriod + .06), z), start);
    previous = start;
  }
  assert.equal(jetWakeStrength(0), 0);
  assert.equal(jetWakeStrength(.2), 1);
  assert.ok(jetWakeStrength(.75) > 0 && jetWakeStrength(.75) < 1);
  assert.equal(jetWakeStrength(1.4), 0);
  assert.equal(jetWakeStrength(flightPeriod), 0);
});

test("deck warning expires without a hit, and the wing reaches a car later than the nose", async () => {
  const { flightEvent, flightContact, warningSeconds } = await load("src/config/drivingChallenges.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const at = z => flightEvent(warningSeconds + Math.sqrt((42-z)/10));
  for (const { footprint } of VEHICLES) {
    const contact = (from, to, x, z=0) => flightContact(from, to, x, z, Math.PI/2, footprint);
    assert.equal(contact(flightEvent(5.99), flightEvent(6), 0), null);
    assert.equal(contact(at(10), at(6), 0), null);
    const nose = contact(at(6), at(3), 0);
    assert.ok(nose && nose.z > 4.9 && nose.z < 5.1);
    for (const side of [-1, 1]) {
      const x = side * 2.55;
      assert.equal(contact(at(6), at(3), x), null);
      // Both endpoints are clear at low frame rates. The swept path still hits.
      const wing = contact(at(2), at(-4), x);
      assert.ok(wing && Math.abs(wing.z) < .4);
      assert.equal(contact(at(2), at(-4), side * 4.1), null);
      assert.equal(contact(at(-4), at(-8), x), null);
    }
    assert.equal(contact(at(-60), at(-66), 0, -70), null);
  }
});

test("deck has one through lane, separated refuges and one tight reverse parallel bay", async () => {
  const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { carrierBarriers, jetRows, refuges, runwayHalfWidth, deckEdge } = await load("src/config/carrierLayout.ts");
  const { flightEvent, runwayStrip } = await load("src/config/drivingChallenges.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const level = GAME_LEVELS[6];
  const spots = expandParkingLayoutToSpots(level);
  assert.deepEqual(level.targetSpots, ["B-3"]);
  assert.equal(level.silentEmptySpots?.length ?? 0,0);
  assert.equal(spots.length,10);
  const [tx,,tz] = spots.find(s => s.id === "B-3").position;
  assert.ok(tx < 0 && level.spotWidth <= 1.18 && level.spotDepth <= 3);
  assert.ok(deckEdge - runwayHalfWidth <= 2);
  assert.equal(refuges.length,4);
  for (const { footprint, label } of VEHICLES) {
    const blocked = (x,z,yaw=Math.PI/2) => hitsBarrier(x,z,yaw,footprint,Infinity,carrierBarriers);
    const [x,,z] = level.initialPos;
    for (let u=x; u>=0; u-=.05) assert.ok(!blocked(u,z,level.initialRotY), label);
    for (let v=z; v>=tz-5; v-=.05) assert.ok(!blocked(0,v), label);
    assert.ok(!blocked(tx,tz), label);
    for (const side of [-1,1]) {
      const safeX = side*(runwayHalfWidth+deckEdge)/2;
      for (const row of jetRows) {
        for (let u=runwayHalfWidth;u<=deckEdge;u+=.05) assert.ok(blocked(u*side,row),label);
      }
      for (const gap of refuges) {
        assert.ok(!blocked(safeX,gap) && blocked(safeX,gap,0),label);
        assert.ok(!hitsBarrier(safeX,gap,Math.PI/2,footprint,Infinity,[runwayStrip]));
        assert.ok(hitsBarrier(safeX,gap,Math.PI/4,footprint,Infinity,[runwayStrip]));
      }
    }
    for (const v of [...refuges,tz]) {
      const { zone } = flightEvent(6+Math.sqrt((42-v)/10));
      assert.ok(hitsBarrier(0,v,Math.PI/2,footprint,Infinity,[zone]));
      assert.ok(!hitsBarrier(tx,v,Math.PI/2,footprint,Infinity,[zone]));
      assert.ok(hitsBarrier(tx,v,Math.PI/2+.28,footprint,Infinity,[zone]));
    }
  }
});

test("deck rails follow three sides of each refuge and allow a shunt back onto the runway", async () => {
  const { deckStops, carrierBarriers, refuges, runwayHalfWidth, deckEdge, refugeHalfLength } =
    await load("src/config/carrierLayout.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const railAt = (x,z) => deckStops.some(([l,r,b,f]) => l<=x && x<=r && b<=z && z<=f);
  for (const side of [-1,1]) for (const gap of refuges) {
    const lip = side*(runwayHalfWidth+.05);
    assert.ok(!railAt(lip,gap) && railAt(side*(deckEdge+.05),gap));
    for (const sign of [-1,1]) {
      const end = gap+sign*(refugeHalfLength+.05);
      for (let x=runwayHalfWidth+.05;x<deckEdge;x+=.1) assert.ok(railAt(side*x,end));
      assert.ok(railAt(lip,end+sign*.6));
    }
    // Full-lock S turns in and out, with a straight reverse between them.
    for (const { wheelbase, footprint, label } of VEHICLES) {
      const check = (x,z,angle) => assert.ok(!hitsBarrier(side*x,gap+footprint.centerX+z,
        Math.PI/2-side*angle,footprint,Infinity,carrierBarriers), label);
      const radius = wheelbase/Math.tan(.52), offset = 3.77, shunt = .875;
      const angle = Math.acos(1-offset/(2*radius));
      for (let i=0;i<=50;i++) {
        const u = angle*i/50, dx = radius*(1-Math.cos(u)), dz = radius*Math.sin(u);
        for (const sign of [-1,1]) {
          check(offset-dx,sign*(dz-shunt),sign*u);
          check(dx,sign*(2*radius*Math.sin(angle)-dz-shunt),sign*u);
        }
        check(offset,shunt*(i/25-1),0);
      }
    }
  }
});

test("carrier dusk does not overwrite weather selected outside the level", async () => {
  const { enterSceneWeather, useDrivingEnvironment, getLighting } = await load("src/config/drivingEnvironment.ts");
  const state = useDrivingEnvironment.getState;
  state().setPeriod("day");
  state().setRain(true);
  const leave = enterSceneWeather("dusk");
  assert.equal(state().period, "dusk");
  assert.equal(state().rain, false);
  state().setPeriod("night");
  assert.ok(getLighting(state(), "carrier").distance > 100);
  leave();
  assert.equal(state().period, "day");
  assert.equal(state().rain, true);
});

test("rain arrival forces rain locally and restores the previous weather", async () => {
  const { enterSceneWeather, useDrivingEnvironment } = await load("src/config/drivingEnvironment.ts");
  const state = useDrivingEnvironment.getState;
  state().setPeriod("day");
  state().setRain(false);
  const leave = enterSceneWeather("day", true);
  assert.equal(state().period, "day");
  assert.equal(state().rain, true);
  state().setRain(false);
  leave();
  assert.equal(state().period, "day");
  assert.equal(state().rain, false);
});

test("only the old-town campaign level forces rain on arrival", async () => {
  const { GAME_LEVELS } = await load("src/config/gameLevels.ts");
  assert.deepEqual(GAME_LEVELS.map(level => level.arrivalRain === true), [true, false, false, false, false, false, false]);
});

test("ice lot jumps clear each obstacle independently and keep the outer edges closed", async () => {
  const { GAME_LEVELS } = await load("src/config/gameLevels.ts");
  const { gateLamps, snowRails, gateLampTop } = await load("src/config/northernLots.ts");
  const { wallZones } = await load("src/config/drivingChallenges.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const level = GAME_LEVELS.find(l => l.theme === "iceland");
  const barriers = [...snowRails, ...wallZones(level)];
  assert.ok(Math.abs(gateLampTop - 2.704) < 1e-6);
  for (const { footprint } of VEHICLES) {
    const hit = (x, z, bottom, yaw = 0) =>
      hitsBarrier(x, z, yaw, footprint, Infinity, barriers, undefined, bottom);
    for (const { position: [x,,z] } of level.walls) {
      assert.ok(hit(x, z, .65));
      assert.ok(!hit(x, z, .651));
    }
    for (const [x,z] of gateLamps) {
      // The lamp and the end of a wall share the same approach.
      assert.ok(hit(x, z, 0));
      assert.ok(hit(x, z, 1));
      assert.ok(hit(x, z, gateLampTop, Math.PI / 3));
      assert.ok(!hit(x, z, gateLampTop + .001, Math.PI / 3));
      assert.ok(hit(x, z, gateLampTop - .01));
    }
    assert.ok(hit(11, 0, 8));
  }
});

test("ice jumps match the original 60 Hz arc at 30, 60 and 120 Hz", async () => {
  const { jumpStep } = await load("src/config/drivingChallenges.ts");
  for (const fps of [30, 60, 120]) {
    for (const twice of [false, true]) {
      let state = { height: 0, velocity: 0 };
      for (let i = 0; i < fps * 2; i++) {
        state = jumpStep(state.height, state.velocity, i === 0 || (twice && i === fps / 5), 1 / fps);
        if (i + 1 === fps / 2) {
          assert.ok(Math.abs(state.height - (twice ? 4.335 : 2.175)) < 1e-6);
        }
      }
      assert.deepEqual(state, { height: 0, velocity: 0 });
    }
  }
});

for (const [index, theme, targets, zones] of [
  [5, "iceland", ["A-4","A-5"], "snowRails"],
  [3, "garage", ["A-6"], "garageBarriers"],
]) {
  test(`${theme} keeps the approach and marked bays clear of parked vehicles`, async () => {
    const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
    const { hitsBarrier } = await load("src/config/parkingCollision.ts");
    const { wallZones } = await load("src/config/drivingChallenges.ts");
    const northern = await load("src/config/northernLots.ts");
    const { VEHICLES } = await load("src/config/vehicles.ts");
    const level = GAME_LEVELS[index];
    const barriers = [...northern[zones], ...wallZones(level)];
    assert.deepEqual(level.targetSpots, targets);
    const spots = expandParkingLayoutToSpots(level);
    if (theme === "garage") {
      assert.equal(level.silentEmptySpots?.length ?? 0, 0);
      assert.equal(spots.length, 24);
      const b1x = spots.find(s=>s.id === "B-1").position[0];
      const a6x = spots.find(s=>s.id === "A-6").position[0];
      assert.ok(Math.abs(b1x - a6x) < .2);
    }
    for (const spot of spots) {
      if (targets.includes(spot.id) || level.silentEmptySpots?.includes(spot.id)) continue;
      const [x,,z] = spot.position;
      const halfWidth = (spot.spotWidth ?? level.spotWidth)/2;
      const halfDepth = spot.spotDepth/2;
      const side = Math.abs(Math.sin(spot.rotation[1])) > .5;
      const w = side ? halfDepth : halfWidth, d = side ? halfWidth : halfDepth;
      barriers.push([x-w,x+w,z-d,z+d]);
    }
    for (const { footprint, label } of VEHICLES) {
      const blocked = (x,z,yaw=Math.PI/2) => hitsBarrier(x,z,yaw,footprint,Infinity,barriers);
      assert.ok(!blocked(level.initialPos[0],level.initialPos[2],level.initialRotY));
      for (const id of targets) {
        const [x,,z] = spots.find(spot => spot.id === id).position;
        assert.ok(!blocked(x,z), label);
      }
      if (theme === "iceland") {
        const [x,,z] = spots.find(s=>s.id === "A-6").position;
        assert.ok(blocked(x,z), "A-6 is occupied by the pickup");
        for (let v=1; v<=8; v+=.05) assert.ok(!blocked(x,v), label);
      }
      assert.ok(blocked(11.24,5.8), "end wall");
      if (theme === "garage") {
        assert.equal(level.initialRotY, Math.PI);
        const [x,,z] = spots.find(s=>s.id === "B-1").position;
        assert.ok(blocked(x,z), "B-1 blocks the shortcut opposite A-6");
        // Follow the left aisle past the junction, then back along the cross aisle.
        for (let u=0; u>=-6.45; u-=.05) assert.ok(!blocked(u,8,Math.PI), label);
        for (let v=8; v>=-2; v-=.05) assert.ok(!blocked(-6.45,v), label);
        for (let u=-5.8; u<=2.85; u+=.05) assert.ok(!blocked(u,-.31,Math.PI), label);
        assert.ok(blocked(0,-8.25), "mall entrance");
        assert.ok(blocked(northern.strayCart.x,northern.strayCart.z), "shopping cart");
      }
    }
  });
}

test("all targets accept both headings for each vehicle, and reject crossing the side line", async () => {
  const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const { carCornersFullyInsideSpot } = await load("src/components/parking/parkingFit.ts");
  for (const level of GAME_LEVELS) {
    const targets = expandParkingLayoutToSpots(level).filter(s => level.targetSpots.includes(s.id));
    for (const spot of targets) {
      const width = spot.spotWidth ?? level.spotWidth;
      const yaw = spot.rotation[1];
      for (const { footprint: { centerX, halfLength, halfWidth }, label } of VEHICLES) {
        for (const sign of [-1, 1]) {
          const pose = new Matrix4().makeRotationY(yaw + sign*Math.PI/2).setPosition(...spot.position);
          const corners = [-1,1].flatMap(x => [-1,1].map(z =>
            new Vector3(centerX+x*halfLength,0,z*halfWidth).applyMatrix4(pose)));
          const inside = () => carCornersFullyInsideSpot(corners,spot.position,spot.rotation,
            width,spot.spotDepth,new Quaternion(),new Vector3());
          assert.ok(inside(), level.label + label);
          const offset = width/2 - halfWidth + .02;
          for (const corner of corners) corner.add(new Vector3(Math.cos(yaw)*offset,0,-Math.sin(yaw)*offset));
          assert.ok(!inside(), level.label + label);
        }
      }
    }
  }
});

test("garage aisle stays aligned all the way to the low walls at A-6", async () => {
  const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
  const spots = expandParkingLayoutToSpots(GAME_LEVELS[3]);
  for (let i=1; i<=6; i++) {
    const a = spots.find(s => s.id === `A-${i}`);
    const b = spots.find(s => s.id === `B-${7-i}`);
    const gap = b.position[2] - a.position[2] - (a.spotDepth + b.spotDepth)/2;
    assert.ok(Math.abs(gap - 1.28) < 1e-6);
  }
  for (const wall of GAME_LEVELS[3].walls) {
    assert.equal(wall.position[1], wall.args[1]/2);
    assert.equal(wall.args[1], .54);
  }
});

test("garage contacts report the struck wall only, with no feedback outside it", async () => {
  const { GAME_LEVELS } = await load("src/config/gameLevels.ts");
  const { garageBarriers } = await load("src/config/northernLots.ts");
  const { wallZones } = await load("src/config/drivingChallenges.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { getVehicleConfig } = await load("src/config/vehicles.ts");
  const level = GAME_LEVELS[3];
  const { footprint } = getVehicleConfig(level.initialVehicle.modelId);
  const zones = [...garageBarriers, ...wallZones(level)];
  const contacts = [];
  const hit = (x,z,yaw) => hitsBarrier(x,z,yaw,footprint,Infinity,zones,
    i => contacts.push(i - garageBarriers.length));
  assert.ok(!hit(2.8,-.31,0));
  assert.ok(hit(2.86,-.31,0));
  assert.ok(hit(0,-6.36,-Math.PI/2));
  assert.deepEqual(contacts,[1,0]);
});

test("ice increases stopping distance in both gears across frame rates", async () => {
  const { iceSlip, rollingSpeed } = await load("src/config/drivingChallenges.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const distance = (initial, fps, braking, z) => {
    const step = 60/fps;
    let speed = initial, x = 0;
    for (let i=0; speed && i<fps*6; i++) {
      speed = rollingSpeed(speed, braking, iceSlip(z,speed), step);
      x += speed * VEHICLES[0].wheelRadius * step;
    }
    assert.equal(speed,0);
    return x;
  };
  assert.equal(rollingSpeed(.2,false,0,1),.2*.95);
  assert.equal(rollingSpeed(.2,true,0,1),.2*.9);
  for (const fps of [30,60,120]) {
    const coast = distance(.2,fps,false,8);
    const brake = distance(.2,fps,true,8);
    assert.ok(coast > 3.2 && coast < 3.5);
    assert.ok(brake > 1 && brake < 1.3);
    assert.equal(distance(-.2,fps,false,8),-coast);
    assert.equal(distance(-.2,fps,true,8),-brake);
    assert.ok(distance(.2,fps,false,-2) > 1.4);
    assert.ok(Math.abs(distance(-.03,fps,true,-2)) < .05);
  }
});

test("ice steering keeps turning briefly after release and responds directly at a crawl", async () => {
  const { iceSlip, iceSteering } = await load("src/config/drivingChallenges.ts");
  for (const fps of [30,60,120]) {
    let steer = .52;
    for (let i=0;i<fps/2;i++) steer = iceSteering(steer,0,iceSlip(8,.2),1/fps);
    assert.ok(steer > .06 && steer < .07);
    assert.equal(iceSteering(steer,-.2,iceSlip(8,.03),1/fps),-.2);
  }
});

test("ice retains lateral inertia at speed but recovers grip at the bays and stops drifting", async () => {
  const { iceSlip, lateralVelocity } = await load("src/config/drivingChallenges.ts");
  const slip = iceSlip(8,.2);
  assert.ok(slip > iceSlip(-2,.2));
  assert.equal(slip, iceSlip(8,-.2));
  assert.equal(iceSlip(8,.03), 0);
  const slide = lateralVelocity(0,.2,.1,slip,1/60);
  const decay = lateralVelocity(slide,.2,0,slip,1/60);
  assert.ok(slide > decay && decay > 0);
  assert.equal(lateralVelocity(slide,0,0,slip,1/60), 0);
  assert.equal(lateralVelocity(slide,.03,0,0,1/60), 0);
});

test("player shadow substitutes stay lightweight and follow each vehicle footprint", async () => {
  const { vehicleShadow } = await load("src/components/vehicleShadow.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  for (const vehicle of VEHICLES) {
    const mesh = vehicleShadow(vehicle);
    mesh.computeBoundingBox();
    const { min, max } = mesh.boundingBox;
    const { centerX, halfLength, halfWidth } = vehicle.footprint;
    assert.ok(mesh.index.count / 3 < 500, vehicle.label);
    assert.ok(Math.abs(min.y) < .01 && max.y > .6 && max.y < .85);
    assert.ok(Math.abs(max.x - centerX - halfLength) < .15);
    assert.ok(Math.abs(min.x - centerX + halfLength) < .15);
    assert.ok(Math.abs(max.z - halfWidth) < .08 && Math.abs(min.z + halfWidth) < .08);
    mesh.dispose();
  }
});

test("asphalt worker pixels match the synchronous fallback used without Worker support", async () => {
  const { bakeAsphalt, PARKING_ASPHALT } = await load("src/components/parking/asphaltPixels.ts");
  const { prepareAsphalt, getParkingAsphaltMaterial } = await load("src/components/parking/parkingAsphalt.ts");
  prepareAsphalt();
  const surface = getParkingAsphaltMaterial();
  const pixels = bakeAsphalt();
  for (const [texture, data] of [[surface.map,pixels.color], [surface.normalMap,pixels.normal],
    [surface.roughnessMap,pixels.roughness]]) {
    assert.equal(data.byteLength, PARKING_ASPHALT.detailResolution ** 2 * 4);
    assert.deepEqual(texture.image.data, data);
  }
  assert.equal(pixels.weather.byteLength, PARKING_ASPHALT.weatherResolution ** 2 * 4);
});

test("every campaign level places a reachable floating bonus star clear of parked cars and barriers", async () => {
  const { GAME_LEVELS, expandParkingLayoutToSpots } = await load("src/config/gameLevels.ts");
  const { VEHICLES } = await load("src/config/vehicles.ts");
  const { wallZones } = await load("src/config/drivingChallenges.ts");
  const { hitsBarrier } = await load("src/config/parkingCollision.ts");
  const { snowRails, garageBarriers } = await load("src/config/northernLots.ts");
  const { carrierBarriers } = await load("src/config/carrierLayout.ts");
  const { roofBarriers } = await load("src/config/roofLayout.ts");

  for (const level of GAME_LEVELS) {
    assert.ok(Array.isArray(level.bonusStarPos), `level ${level.id} has bonusStarPos`);
    const [sx, sy, sz] = level.bonusStarPos;
    assert.ok(sy >= 0.4 && sy <= 1.1, `level ${level.id} star height ${sy}`);
    if (level.boundary) {
      const half = (level.boundary.size - (level.boundary.thickness ?? 0)) / 2;
      assert.ok(Math.abs(sx) < half - 0.6 && Math.abs(sz) < half - 0.6, `level ${level.id} star inside fence`);
    }
    const spots = expandParkingLayoutToSpots(level);
    const emptyIds = new Set([...level.targetSpots, ...(level.silentEmptySpots ?? [])]);
    for (const spot of spots) {
      if (emptyIds.has(spot.id)) continue;
      const size = new Vector3(spot.spotWidth ?? level.spotWidth, 1, spot.spotDepth);
      const matrix = new Matrix4().makeRotationY(spot.rotation[1]).setPosition(...spot.position);
      const box = new Box3().setFromCenterAndSize(new Vector3(), size).applyMatrix4(matrix);
      assert.ok(!box.containsPoint(new Vector3(sx, 0, sz)), `level ${level.id} star clear of parked spot ${spot.id}`);
    }
    const fixed = level.theme === "iceland" ? snowRails
      : level.theme === "garage" ? garageBarriers
      : level.theme === "carrier" ? carrierBarriers
      : level.theme === "roof" ? roofBarriers : [];
    const barriers = [...fixed, ...wallZones(level)];
    for (const { label, footprint } of VEHICLES) {
      const canTouch = [0, Math.PI / 2, Math.PI, -Math.PI / 2].some(
        (yaw) => !hitsBarrier(sx, sz, yaw, footprint, Infinity, barriers),
      );
      assert.ok(canTouch, `level ${level.id} star reachable by ${label}`);
    }
  }
});

test("three-star progress merges multi-run achievements cumulatively per level", async () => {
  const { countLevelStars, mergeLevelWinProgress } = await load("src/config/levelProgress.ts");
  let map = {};

  // Run 1: passed with collision, no bonus star, exterior camera -> passed ✓ + 0 stars (3 hollow)
  const r1 = mergeLevelWinProgress(map, 1, { noHit: false, bonusStar: false, cockpit: false });
  map = r1.nextMap;
  assert.equal(r1.summary.merged.passed, true);
  assert.equal(countLevelStars(r1.summary.merged), 0);

  // Run 2: collected bonus star + no collision -> 2 stars lit
  const r2 = mergeLevelWinProgress(map, 1, { noHit: true, bonusStar: true, cockpit: false });
  map = r2.nextMap;
  assert.equal(countLevelStars(r2.summary.merged), 2);
  assert.deepEqual(r2.summary.newlyLit, { noHit: true, bonusStar: true, cockpit: false });

  // Run 3: dedicated cockpit run (even with 1 bump & skipping bonus star) -> merges to full 3 stars!
  const r3 = mergeLevelWinProgress(map, 1, { noHit: false, bonusStar: false, cockpit: true });
  map = r3.nextMap;
  assert.equal(countLevelStars(r3.summary.merged), 3);
  assert.deepEqual(r3.summary.merged, { passed: true, noHit: true, bonusStar: true, cockpit: true });
  assert.deepEqual(r3.summary.newlyLit, { noHit: false, bonusStar: false, cockpit: true });
});
