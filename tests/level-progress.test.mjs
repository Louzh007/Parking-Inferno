import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/config/levelProgress.ts"],
  platform: "node", format: "cjs", write: false,
});
const legacy = "hell-parking:level-progress:v1";
const none = { noHit: false, bonusStar: false, cockpit: false };
const clean = { ...none, noHit: true };
const pickup = { ...none, bonusStar: true };

function sharedStorage() {
  const data = new Map();
  return {
    writes: [],
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      data.set(key, value);
      this.writes.push(key);
    },
  };
}

function tab(localStorage) {
  const window = new EventTarget();
  Object.defineProperty(window, "localStorage", {
    get() {
      if (!localStorage) throw new Error("storage disabled");
      return localStorage;
    },
  });
  const module = { exports: {} };
  new Function("module", "window", outputFiles[0].text)(module, window);
  return {
    ...module.exports,
    notify(key) { window.dispatchEvent(Object.assign(new Event("storage"), { key })); },
  };
}

test("a stale tab reads v1 and recently earned stars before deciding which are new", () => {
  const storage = sharedStorage();
  storage.setItem(legacy, JSON.stringify({ 2: { passed: true, ...clean } }));
  const first = tab(storage), second = tab(storage);
  const stale = second.loadLevelProgress();
  first.recordLevelWin({}, 2, pickup);
  const { summary, nextMap } = second.recordLevelWin(stale, 2, { ...pickup, cockpit: true });
  assert.deepEqual(summary.newlyLit, { ...none, cockpit: true });
  assert.equal(second.countLevelStars(summary.merged), 3);
  assert.deepEqual(nextMap, first.loadLevelProgress());
  assert.deepEqual(stale[2], { passed: true, ...clean });
});

test("independent writes to the same or different levels survive in either order", () => {
  for (const reverse of [false, true]) {
    const storage = sharedStorage();
    const a = tab(storage), b = tab(storage);
    const one = a.mergeLevelWinProgress({}, 1, clean).nextMap;
    const two = b.mergeLevelWinProgress({}, 1, pickup).nextMap;
    const other = b.mergeLevelWinProgress(two, 2, none).nextMap;
    const writes = [() => a.saveLevelProgress(one), () => b.saveLevelProgress(other)];
    for (const save of reverse ? writes.reverse() : writes) save();
    assert.deepEqual(tab(storage).loadLevelProgress(), {
      1: { passed: true, ...clean, bonusStar: true },
      2: { passed: true, ...none },
    });
    const count = storage.writes.length;
    const replay = a.recordLevelWin(one, 1, pickup);
    assert.deepEqual(replay.summary.newlyLit, none);
    assert.equal(storage.writes.length, count);
  }
});

test("a storage subscription catches early and repeated events without writing back", () => {
  const storage = sharedStorage();
  const a = tab(storage), b = tab(storage);
  let current = a.loadLevelProgress();
  let calls = 0;
  b.recordLevelWin({}, 1, clean);
  const unsubscribe = a.subscribeLevelProgress(() => current, next => {
    current = next;
    calls++;
  });
  assert.equal(calls, 1);
  b.recordLevelWin({}, 1, pickup);
  const count = storage.writes.length;
  a.notify("unrelated");
  assert.equal(calls, 1);
  for (const key of storage.writes.slice()) a.notify(key);
  assert.equal(current[1].bonusStar, true);
  assert.equal(calls, 2);
  assert.equal(storage.writes.length, count);
  unsubscribe();
  b.recordLevelWin({}, 2, none);
  a.notify(storage.writes.at(-1));
  assert.equal(calls, 2);
});

test("blocked storage and full quota retain in-memory wins across retries", () => {
  const full = sharedStorage();
  full.setItem = () => { throw new Error("quota exceeded"); };
  for (const storage of [null, full]) {
    const a = tab(storage);
    const first = a.recordLevelWin(a.loadLevelProgress(), 1, pickup);
    const second = a.recordLevelWin(first.nextMap, 1, clean);
    assert.deepEqual(second.summary.merged, { passed: true, ...clean, bonusStar: true });
    assert.deepEqual(second.summary.newlyLit, clean);
  }
});

test("invalid legacy data does not block valid new progress", () => {
  const storage = sharedStorage();
  storage.setItem(legacy, "{bad data");
  const a = tab(storage);
  a.recordLevelWin({}, 3, none);
  assert.deepEqual(a.loadLevelProgress(), { 3: { passed: true, ...none } });
});
