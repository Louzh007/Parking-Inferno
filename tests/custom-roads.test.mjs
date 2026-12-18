// Run: node --test tests/custom-roads.test.mjs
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

const custom = await loadTypeScript("../src/config/customLevels.ts");
const roads = await loadTypeScript("../src/config/roads.ts");
const {
  CUSTOM_MAP_STORAGE_KEY, createCustomMap, createRoad, cloneCustomMap,
  loadCustomMaps, saveCustomMaps, customMapToGameLevel, roadEditorBounds,
  validateCustomMap,
} = custom;
const storedValues = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storedValues.get(key) ?? null,
    setItem: (key, value) => storedValues.set(key, String(value)),
  },
};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);

function straightRoad() {
  return { ...createRoad(), nodes: roads.createRoadNodes([{ x: -5, z: 0 }, { x: 5, z: 0 }]) };
}

test("v1 maps without roads load without losing their existing entities", () => {
  const old = createCustomMap("旧停车场");
  delete old.roads;
  storedValues.set(CUSTOM_MAP_STORAGE_KEY, JSON.stringify([old]));
  const [loaded] = loadCustomMaps();
  assert.deepEqual(loaded, { ...old, roads: [] });
  assert.deepEqual(customMapToGameLevel(loaded).roads, []);
});

test("Bezier controls, road dimensions and transforms survive save and playback conversion", () => {
  const map = createCustomMap("曲线道路存档");
  const road = { ...createRoad(1.2, -0.8), rotationY: Math.PI / 3, width: 3.4, curbHeight: 0.5, curbWidth: 0.24 };
  road.nodes[0].out.z -= 0.4;
  map.roads = [road];
  saveCustomMaps([map]);
  const [loaded] = loadCustomMaps();
  assert.deepEqual(loaded, map);
  const runtime = customMapToGameLevel(loaded).roads[0];
  assert.deepEqual(runtime.position, [road.x, 0, road.z]);
  near(runtime.rotationY, -road.rotationY);
  assert.equal(runtime.width, road.width);
  assert.equal(runtime.curbWidth, road.curbWidth);
  assert.equal(runtime.curbHeight, road.curbHeight);
  assert.deepEqual(runtime.nodes, road.nodes);
  const point = road.nodes[0].out;
  const editorX = road.x + point.x * Math.cos(road.rotationY) - point.z * Math.sin(road.rotationY);
  const editorZ = road.z + point.x * Math.sin(road.rotationY) + point.z * Math.cos(road.rotationY);
  near(runtime.position[0] + point.x * Math.cos(runtime.rotationY) + point.z * Math.sin(runtime.rotationY), editorX);
  near(runtime.position[2] - point.x * Math.sin(runtime.rotationY) + point.z * Math.cos(runtime.rotationY), editorZ);
  runtime.nodes[0].out.x += 5;
  assert.notEqual(runtime.nodes[0].out.x, loaded.roads[0].nodes[0].out.x, "runtime owns a separate control-point copy");
});

test("map duplication gives roads independent IDs and deeply independent controls", () => {
  const source = createCustomMap();
  source.roads = [createRoad()];
  const copy = cloneCustomMap(source);
  assert.notEqual(copy.roads[0].id, source.roads[0].id);
  const { id: sourceId, ...originalRoad } = source.roads[0];
  const { id: copyId, ...copiedRoad } = copy.roads[0];
  assert.ok(sourceId && copyId);
  assert.deepEqual(copiedRoad, originalRoad);
  copy.roads[0].nodes[1].x += 1;
  copy.roads[0].nodes[1].in.z += 2;
  copy.roads[0].nodes[1].out.x += 3;
  assert.notDeepEqual(copy.roads[0].nodes[1], source.roads[0].nodes[1]);
  assert.deepEqual(source.roads[0], { id: sourceId, ...originalRoad });
});

test("maps with many independently duplicated roads retain every road after reload", () => {
  const map = createCustomMap("道路草稿集合");
  map.roads = Array.from({ length: 65 }, () => createRoad());
  saveCustomMaps([map]);
  const [loaded] = loadCustomMaps();
  assert.equal(loaded.id, map.id);
  assert.deepEqual(loaded.roads, map.roads);
});

test("rotated road bounds include both curbs and validation catches the whole footprint", () => {
  const map = createCustomMap();
  const road = { ...straightRoad(), x: 10.4, rotationY: Math.PI / 2 };
  map.roads = [road];
  const bounds = roadEditorBounds(road);
  near(bounds.minX, 10.4 - road.width / 2 - road.curbWidth);
  near(bounds.maxX, 10.4 + road.width / 2 + road.curbWidth);
  assert.ok(bounds.maxX > 12, "the center fits but the curb crosses the editable edge");
  assert.ok(validateCustomMap(map).some((error) => error.includes("路沿超出")));
});

test("spawn is allowed inside a road and at either open end but cannot overlap its curbs", () => {
  for (const rotationY of [0, Math.PI / 2, Math.PI / 4]) {
    const map = createCustomMap();
    map.walls = [];
    const road = { ...straightRoad(), rotationY };
    map.roads = [road];
    const toWorld = (x, z) => ({
      x: x * Math.cos(rotationY) - z * Math.sin(rotationY),
      z: x * Math.sin(rotationY) + z * Math.cos(rotationY),
      rotationY: -rotationY,
    });
    map.spawn = toWorld(0, 0);
    assert.deepEqual(validateCustomMap(map), [], "the clear lane is usable");
    for (const end of [-5.8, 5.8]) {
      map.spawn = toWorld(end, 0);
      assert.deepEqual(validateCustomMap(map), [], "the road's entrance and exit remain open");
    }
    map.spawn = toWorld(0, road.width / 2);
    assert.ok(validateCustomMap(map).some((error) => error.includes("道路路沿重叠")), `rotated curb blocks the spawn at ${rotationY}`);
  }
});

test("degenerate saved drafts remain editable and cannot start a challenge", () => {
  const map = createCustomMap("未完成的弯道");
  map.roads = [straightRoad()];
  map.roads[0].nodes = roads.createRoadNodes([{ x: 0, z: 0 }, { x: 0, z: 0 }]);
  saveCustomMaps([map]);
  const [loaded] = loadCustomMaps();
  assert.equal(loaded.name, map.name);
  assert.equal(loaded.roads.length, 1);
  assert.ok(validateCustomMap(loaded).some((error) => error.includes("道路")));
});

test("unsafe stored road data is rejected before any geometry is built", () => {
  for (const mutate of [
    (road) => { road.nodes[0].in.x = "not a coordinate"; },
    (road) => { road.width = 0; },
    (road) => { road.curbHeight = 0.05; },
    (road) => { road.nodes = Array.from({ length: 10000 }, () => road.nodes[0]); },
    (road) => { road.nodes[0] = null; },
  ]) {
    const invalid = createCustomMap("损坏数据");
    invalid.roads = [createRoad()];
    mutate(invalid.roads[0]);
    const valid = createCustomMap("仍保留的地图");
    storedValues.set(CUSTOM_MAP_STORAGE_KEY, JSON.stringify([invalid, valid]));
    const loaded = loadCustomMaps();
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].id, valid.id);
  }
});
