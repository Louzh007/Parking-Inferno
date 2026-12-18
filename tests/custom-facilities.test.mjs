// Run: node --test tests/custom-facilities.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

async function loadTypeScript(relativePath) {
  const result = await build({
    entryPoints: [fileURLToPath(new URL(relativePath, import.meta.url))],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    logLevel: "silent",
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}

const [custom, boundary, entrancePlan] = await Promise.all([
  loadTypeScript("../src/config/customLevels.ts"),
  loadTypeScript("../src/components/parking/boundaryLayout.ts"),
  loadTypeScript("../src/config/parkingEntrance.ts"),
]);
const { getParkingEntrancePlan } = entrancePlan;
const {
  CUSTOM_MAP_STORAGE_KEY,
  cloneCustomMap,
  createCustomMap,
  createFacility,
  customMapToGameLevel,
  facilityEditorBounds,
  loadCustomMaps,
  saveCustomMaps,
  validateCustomMap,
} = custom;

const storedValues = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storedValues.get(key) ?? null,
    setItem: (key, value) => storedValues.set(key, String(value)),
  },
};

const near = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} ≠ ${expected}`);

function configuredMap() {
  const map = createCustomMap("设施保存回归");
  map.facilities = [
    { ...createFacility("entrance", -3, -4), rotationY: Math.PI / 2, width: 2.1, flipZ: true },
    { ...createFacility("fence", 0, 2), rotationY: Math.PI / 4, width: 6.5, height: 1.4 },
    { ...createFacility("carport", 4, 0), rotationY: -Math.PI / 6, width: 4, depth: 3, height: 1.6 },
    { ...createFacility("barrier", -4, 3), rotationY: Math.PI / 3, width: 1.8, depth: 0.42, height: 0.5 },
  ];
  return map;
}

test("existing v1 maps retain their content when facilities were never stored", () => {
  const oldMap = createCustomMap("原有停车场");
  delete oldMap.facilities;
  delete oldMap.parkingRows;
  storedValues.set(CUSTOM_MAP_STORAGE_KEY, JSON.stringify([oldMap]));
  const loaded = loadCustomMaps();
  assert.equal(loaded.length, 1);
  assert.deepEqual(loaded[0], { ...oldMap, facilities: [], parkingRows: [] });
  assert.deepEqual(customMapToGameLevel(loaded[0]).facilities ?? [], []);
});

test("all facility types survive persistence and become playable level configuration", () => {
  const map = configuredMap();
  saveCustomMaps([map]);
  const [loaded] = loadCustomMaps();
  assert.deepEqual(loaded, map);
  const game = customMapToGameLevel(loaded);
  assert.equal(game.facilities.length, map.facilities.length);
  for (let index = 0; index < map.facilities.length; index++) {
    const editor = map.facilities[index];
    const runtime = game.facilities[index];
    assert.equal(runtime.kind, editor.kind);
    assert.deepEqual(runtime.position, [editor.x, 0, editor.z]);
    near(runtime.rotationY, -editor.rotationY, "SVG angle maps to Three yaw");
    assert.equal(runtime.width, editor.width);
    assert.equal(runtime.flipZ ?? false, editor.flipZ ?? false);
    if (editor.depth !== undefined) assert.equal(runtime.depth, editor.depth);
    if (editor.height !== undefined) assert.equal(runtime.height, editor.height);
  }
});

test("duplicating a map gives independent facility IDs and independent editable data", () => {
  const source = configuredMap();
  const copy = cloneCustomMap(source);
  assert.notEqual(copy.id, source.id);
  assert.equal(copy.facilities.length, source.facilities.length);
  for (let index = 0; index < source.facilities.length; index++) {
    assert.notEqual(copy.facilities[index].id, source.facilities[index].id);
    const { id: originalId, ...originalData } = source.facilities[index];
    const { id: copiedId, ...copiedData } = copy.facilities[index];
    assert.ok(originalId && copiedId);
    assert.deepEqual(copiedData, originalData);
  }
  copy.facilities[0].width += 1;
  copy.facilities[1].x += 2;
  assert.notEqual(copy.facilities[0].width, source.facilities[0].width);
  assert.notEqual(copy.facilities[1].x, source.facilities[1].x);
});


test("entrance flips persist and clone independently without moving or rotating the component", () => {
  const map = configuredMap();
  const originalPose = { x: map.facilities[0].x, z: map.facilities[0].z, rotationY: map.facilities[0].rotationY };
  saveCustomMaps([map]);
  const [loaded] = loadCustomMaps();
  assert.equal(loaded.facilities[0].flipZ, true);
  const copied = cloneCustomMap(loaded);
  assert.equal(copied.facilities[0].flipZ, true);
  copied.facilities[0].flipZ = false;
  assert.equal(loaded.facilities[0].flipZ, true, "editing a copy never changes the saved original");
  for (const candidate of [loaded, copied]) {
    const facility = candidate.facilities[0];
    assert.deepEqual({ x: facility.x, z: facility.z, rotationY: facility.rotationY }, originalPose);
    const runtime = customMapToGameLevel(candidate).facilities[0];
    assert.deepEqual(runtime.position, [originalPose.x, 0, originalPose.z]);
    near(runtime.rotationY, -originalPose.rotationY, "flip preserves the selected rotation");
    assert.equal(runtime.flipZ, facility.flipZ);
  }
});

test("legacy entrances without a flip flag keep their original orientation", () => {
  const map = createCustomMap("旧入口地图");
  const facility = createFacility("entrance", 1, 2);
  delete facility.flipZ;
  map.facilities = [facility];
  storedValues.set(CUSTOM_MAP_STORAGE_KEY, JSON.stringify([map]));
  const [loaded] = loadCustomMaps();
  const runtime = customMapToGameLevel(loaded).facilities[0];
  assert.equal(loaded.facilities[0].flipZ ?? false, false);
  assert.equal(runtime.flipZ ?? false, false);
  assert.deepEqual(getParkingEntrancePlan(runtime.width, runtime.flipZ), getParkingEntrancePlan(runtime.width, false));
});

test("flipping mirrors local Z while keeping the left booth and closer approach bollards", () => {
  const normal = getParkingEntrancePlan(1.8);
  const original = structuredClone(normal);
  const flipped = getParkingEntrancePlan(1.8, true);
  assert.deepEqual(normal, original, "creating a mirrored plan does not mutate an existing one");
  assert.ok(normal.booth.x < -normal.width / 2);
  near(flipped.booth.x, normal.booth.x, "booth remains to the local left");
  near(flipped.booth.z, -normal.booth.z, "booth swaps front and back");
  near(flipped.hinge.x, normal.hinge.x, "hinge keeps local X");
  near(flipped.hinge.z, -normal.hinge.z, "hinge mirrors along Z");
  assert.equal(flipped.bollards.length, 4);
  for (const [index, post] of normal.bollards.entries()) {
    near(flipped.bollards[index].x, post.x, "bollard keeps local X");
    near(flipped.bollards[index].z, -post.z, "bollard mirrors along Z");
    assert.ok(Math.abs(post.x) > normal.width / 2, "posts remain outside the clear lane");
  }
  const approachPosts = normal.bollards.filter((post) => post.z > 0);
  assert.equal(approachPosts.length, 2);
  for (const post of approachPosts) {
    near(post.z, 0.25, "approach pair is closer to the gate");
    near(Math.abs(post.z - normal.hinge.z), 0.45, "approach pair distance to hinge");
  }
  assert.deepEqual(normal.bollards.filter((post) => post.z < 0).map((post) => post.z), [-1.35, -1.35]);
  near(flipped.bounds.minX, normal.bounds.minX, "local bounds keep left edge");
  near(flipped.bounds.maxX, normal.bounds.maxX, "local bounds keep right edge");
  near(flipped.bounds.minZ, -normal.bounds.maxZ, "bounds swap rear extent");
  near(flipped.bounds.maxZ, -normal.bounds.minZ, "bounds swap front extent");
});

test("rotated mirrored entrances select and validate the mirrored footprint", () => {
  const map = createCustomMap();
  const facility = { ...createFacility("entrance", 11.3, 0), rotationY: Math.PI / 2 };
  map.facilities = [facility];
  assert.ok(validateCustomMap(map).some((error) => error.includes("超出")),
    "the unflipped rear overhang crosses the right map edge");
  const normalBounds = facilityEditorBounds(facility);
  facility.flipZ = true;
  const flippedBounds = facilityEditorBounds(facility);
  assert.deepEqual(validateCustomMap(map), [], "the same pose fits once its front and back are mirrored");
  assert.ok(normalBounds.maxX > 12);
  assert.ok(flippedBounds.maxX < 12);
  near(flippedBounds.minZ, normalBounds.minZ, "a quarter-turn flip does not swap the left booth side");
  near(flippedBounds.maxZ, normalBounds.maxZ, "a quarter-turn flip preserves lane width extent");
});

test("rotated flipped booth collision moves with the booth while the lane stays usable", () => {
  for (const rotationY of [0, Math.PI / 2, Math.PI / 3]) {
    for (const flipZ of [false, true]) {
      const map = createCustomMap();
      map.walls = [];
      const facility = { ...createFacility("entrance"), rotationY, flipZ };
      map.facilities = [facility];
      const plan = getParkingEntrancePlan(facility.width, flipZ);
      const transform = (x, z) => ({
        x: facility.x + x * Math.cos(rotationY) - z * Math.sin(rotationY),
        z: facility.z + x * Math.sin(rotationY) + z * Math.cos(rotationY),
      });
      // A sideways car overlaps the booth at its current side of the gate.
      const boothSide = transform(plan.booth.x, flipZ ? 1 : -1);
      map.spawn = { ...boothSide, rotationY: -rotationY };
      assert.ok(validateCustomMap(map).some((error) => error.includes("设施")),
        `booth blocks its mirrored location at rotation ${rotationY}, flip ${flipZ}`);
      facility.flipZ = !flipZ;
      assert.deepEqual(validateCustomMap(map), [], "the empty former booth location becomes usable");
      facility.flipZ = flipZ;
      map.spawn = { ...transform(0, 0), rotationY: -rotationY - Math.PI / 2 };
      assert.deepEqual(validateCustomMap(map), [], "the car still fits in the net lane in both directions");
    }
  }
});

test("a quarter-turn entrance keeps the booth on the same side in editor and game", () => {
  const map = createCustomMap();
  const entrance = { ...createFacility("entrance", 2, 1), rotationY: Math.PI / 2 };
  map.facilities = [entrance];
  const runtime = customMapToGameLevel(map).facilities[0];
  // The booth is to the local left of the lane and set back into the site.
  const booth = { x: -entrance.width / 2 - 0.62, z: -0.75 };
  const editorX = entrance.x + booth.x * Math.cos(entrance.rotationY) - booth.z * Math.sin(entrance.rotationY);
  const editorZ = entrance.z + booth.x * Math.sin(entrance.rotationY) + booth.z * Math.cos(entrance.rotationY);
  const worldX = runtime.position[0] + booth.x * Math.cos(runtime.rotationY) + booth.z * Math.sin(runtime.rotationY);
  const worldZ = runtime.position[2] - booth.x * Math.sin(runtime.rotationY) + booth.z * Math.cos(runtime.rotationY);
  near(editorX, 2.75, "quarter-turn booth X");
  near(editorZ, 1 - entrance.width / 2 - 0.62, "quarter-turn booth Z");
  near(worldX, editorX, "booth X agrees with canvas");
  near(worldZ, editorZ, "booth Z agrees with canvas");
  const bounds = facilityEditorBounds({ ...entrance, x: 0, z: 0, rotationY: 0 });
  assert.ok(bounds.minX < -entrance.width / 2, "selection includes the side booth");
  assert.ok(bounds.minX <= booth.x && bounds.maxX >= booth.x);
  assert.ok(bounds.minZ <= booth.z && bounds.maxZ >= booth.z);
});

test("spawn validation keeps open lanes and roof space usable while blocking solid pieces", () => {
  const map = createCustomMap();
  map.spawn = { x: 0, z: 0, rotationY: -Math.PI / 2 };
  map.facilities = [createFacility("entrance")];
  assert.deepEqual(validateCustomMap(map), [], "a car may start in the gate's open lane");
  map.facilities = [createFacility("carport")];
  assert.deepEqual(validateCustomMap(map), [], "a car may start underneath the roof");

  const fence = { ...createFacility("fence"), width: 6, rotationY: Math.PI / 4 };
  map.facilities = [fence];
  map.spawn = { x: 2.5, z: 2.5, rotationY: -Math.PI / 4 };
  assert.ok(validateCustomMap(map).some((error) => error.includes("设施")),
    "a diagonal fence end blocks an overlapping vehicle");

  const carport = { ...createFacility("carport"), rotationY: Math.PI / 4 };
  const localPostX = carport.width / 2 + 0.22;
  const localPostZ = carport.depth / 2 + 0.14;
  map.facilities = [carport];
  map.spawn = {
    x: (localPostX - localPostZ) / Math.sqrt(2),
    z: (localPostX + localPostZ) / Math.sqrt(2),
    rotationY: 0,
  };
  assert.ok(validateCustomMap(map).some((error) => error.includes("设施")),
    "a rotated carport post blocks an overlapping vehicle");
});

test("validation catches complete rotated facility footprints crossing the editable edge", () => {
  const base = createCustomMap();
  assert.deepEqual(validateCustomMap(base), []);
  for (const kind of ["entrance", "fence", "carport", "barrier"]) {
    const inside = structuredClone(base);
    const facility = createFacility(kind, 0, 0);
    inside.facilities = [facility];
    assert.deepEqual(validateCustomMap(inside), [], `${kind} at the center is valid`);
    // Its center remains inside, but its 90° footprint crosses the top edge.
    facility.rotationY = Math.PI / 2;
    facility.z = -7.8;
    assert.ok(validateCustomMap(inside).length > 0, `${kind} footprint must stay inside`);
  }
});

test("the containment fence stays closed even with an obsolete entrance setting", () => {
  const layout = boundary.buildFenceLayout({
    size: 40,
    entrance: { side: "south", width: 6, offset: 2 },
  });
  assert.equal(layout.runs.length, 4);
  const r = 20 + layout.thickness / 2;
  for (const point of [[0, -r], [0, r], [-r, 0], [r, 0]]) {
    const onFence = layout.runs.some(({ start, end }) => {
      const dx = end[0] - start[0];
      const dz = end[1] - start[1];
      const lengthSquared = dx * dx + dz * dz;
      const t = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dz) / lengthSquared;
      return t >= 0 && t <= 1 && Math.hypot(start[0] + t * dx - point[0], start[1] + t * dz - point[1]) < 1e-9;
    });
    assert.ok(onFence, `boundary midpoint ${point} is contained`);
  }
  const endpointUses = new Map();
  for (const run of layout.runs) for (const endpoint of [run.start, run.end]) {
    const key = endpoint.join(",");
    endpointUses.set(key, (endpointUses.get(key) ?? 0) + 1);
  }
  assert.equal(endpointUses.size, 4);
  assert.ok([...endpointUses.values()].every((count) => count === 2), "all four corners connect");
});
