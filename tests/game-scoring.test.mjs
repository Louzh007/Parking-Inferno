import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { Object3D } from "three";

const require = createRequire(import.meta.url);
async function load(entry, { imports = {}, document } = {}) {
  const { outputFiles } = await build({
    entryPoints: [entry], bundle: true, write: false, format: "cjs", platform: "node",
    packages: "external", external: Object.keys(imports), jsxFactory: "element",
  });
  const module = { exports: {} };
  const resolve = path => imports[path] ?? require(path);
  // Mount the component's actual Three refs without a renderer or a browser.
  function element(_, props) {
    if (props?.ref) props.ref.current = new Object3D();
  }
  new Function("module", "require", "element", "document", outputFiles[0].text)(
    module, resolve, element, document,
  );
  return module.exports;
}

const { outsideSpawn, updateCockpitPhase, evaluateWin, computeWinScoreLabel } =
  await load("src/config/gameScoring.ts");
const fullRun = {
  collisionCount: 0, hasBonusStar: true, collected: true,
  inCockpit: true, cockpitPhase: "driving",
};

test("the spawn grace circle includes its 2.5-unit boundary and ignores height", () => {
  const spawn = [4, 0, -7];
  assert.equal(outsideSpawn({ x: 5.5, y: 5, z: -9 }, spawn), false);
  assert.equal(outsideSpawn({ x: 5.5, z: -9.01 }, spawn), true);
});

test("switching views before departure is allowed; leaving cockpit afterwards forfeits the star", () => {
  let phase = updateCockpitPhase("starting", true, false);
  phase = updateCockpitPhase(phase, false, false);
  assert.equal(phase, "starting");
  phase = updateCockpitPhase(phase, true, true);
  assert.equal(phase, "driving");
  assert.equal(evaluateWin({ ...fullRun, cockpitPhase: phase }).cockpit, true);
  phase = updateCockpitPhase(phase, false, false);
  assert.equal(phase, "failed");
  assert.equal(updateCockpitPhase(phase, true, false), "failed");
});

test("returning to spawn after an exterior pickup cannot restore cockpit eligibility", () => {
  let phase = updateCockpitPhase("starting", false, true);
  assert.equal(phase, "failed");
  phase = updateCockpitPhase(phase, true, false);
  phase = updateCockpitPhase(phase, true, true);
  assert.deepEqual(evaluateWin({ ...fullRun, cockpitPhase: phase }), {
    noHit: true, bonusStar: true, cockpit: false,
  });
});

test("starless custom levels can finish near spawn without earning a pickup", () => {
  for (const collected of [false, true]) {
    const flags = evaluateWin({ ...fullRun, cockpitPhase: "starting", hasBonusStar: false, collected });
    assert.deepEqual(flags, { noHit: true, bonusStar: false, cockpit: true });
    assert.equal(computeWinScoreLabel(0, flags), "完美入库");
  }
  assert.equal(evaluateWin({ ...fullRun, inCockpit: false, cockpitPhase: "starting" }).cockpit, false);
});

test("only a single three-star run receives the top label; collisions leave other achievements intact", () => {
  assert.equal(computeWinScoreLabel(0, evaluateWin(fullRun)), "人车合一");
  assert.equal(computeWinScoreLabel(0, evaluateWin({ ...fullRun, collected: false })), "完美入库");
  for (const [count, label] of [[1, "稳健入库"], [2, "惊险入库"], [3, "极限入库"], [4, "极限入库"]]) {
    const flags = evaluateWin({ ...fullRun, collisionCount: count });
    assert.deepEqual(flags, { noHit: false, bonusStar: true, cockpit: true });
    assert.equal(computeWinScoreLabel(count, flags), label);
  }
});

test("the star ignores high jumps, attracts nearby cars, and emits one pickup and one sound", async () => {
  const sounds = [];
  let frame;
  const { FloatingBonusStar } = await load("src/components/parking/FloatingBonusStar.tsx", {
    imports: {
      react: { useMemo: fn => fn(), useRef: current => ({ current }) },
      "@react-three/fiber": { useFrame: callback => { frame = callback; } },
      "../../audio/events": { soundEvent: cue => sounds.push(cue) },
    },
  });
  let pickups = 0;
  const pos = { x: 3, y: 1.5, z: -2 };
  FloatingBonusStar({
    position: [3, .62, -2], carRigidBodyRef: { current: { translation: () => pos } },
    onCollect: () => { pickups++; },
  });
  frame({}, 1 / 60);
  pos.y = 0;
  pos.x += 1;
  pos.z += 1;
  frame({}, 1 / 60); // sqrt(2) > pickup radius
  assert.equal(pickups, 0);
  assert.deepEqual(sounds, []);
  pos.z -= .2;
  frame({}, 1 / 60); // sqrt(1.64) < pickup radius
  assert.equal(pickups, 1);
  for (let i = 0; i < 60; i++) frame({}, 1 / 60);
  assert.equal(pickups, 1);
  assert.deepEqual(sounds, [{ type: "scene", cue: "star" }]);
});

test("the cockpit map draws a marker only for a configured, uncollected star", async () => {
  const labels = [];
  const ctx = {
    translate() {}, scale() {}, fillRect() {}, strokeRect() {},
    fillText: (text, x, z) => labels.push([text, x, z]),
  };
  const { createLotMap } = await load("src/components/parking/cockpitPanel.ts", {
    document: { createElement: () => ({ getContext: () => ctx }) },
  });
  const level = { parkingLayout: [], walls: [], bonusStarPos: [4, .62, -6] };
  createLotMap(level, "", false);
  assert.deepEqual(labels, [["★", 4, -6]]);
  labels.length = 0;
  createLotMap(level, "", true);
  createLotMap({ ...level, bonusStarPos: undefined }, "", false);
  assert.deepEqual(labels, []);
});
