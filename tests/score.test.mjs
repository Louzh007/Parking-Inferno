import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { access } from "node:fs/promises";
import { setImmediate as flush } from "node:timers/promises";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    contents: 'export * from "./src/audio/score"; export { GAME_LEVELS } from "./src/config/gameLevels";',
    resolveDir: process.cwd(),
  },
  bundle: true, format: "iife", globalName: "game", write: false,
});
function setup(t, decode = async url => ({ url, duration: 60 })) {
  const started = [], requests = [];
  const song = { pause() {}, play: async () => {}, removeAttribute() {}, load() {} };
  const document = new EventTarget();
  const fetch = async url => {
    requests.push(url);
    return { ok: true, arrayBuffer: async () => url };
  };
  const { createScore, scoreTitles, GAME_LEVELS } = runInNewContext(bundle.outputFiles[0].text + "\ngame", {
    document, fetch, AbortController, Audio: class { constructor() { return song; } },
  });
  const ctx = {
    currentTime: 0,
    createGain: () => ({ connect() {}, gain: { setTargetAtTime(v) { this.value = v; } } }),
    createMediaElementSource: () => ({ connect() {}, disconnect() {} }),
    decodeAudioData: decode,
    createBufferSource: () => ({
      connect(node) { this.gain = node.gain; },
      start(time) { this.when = time; started.push(this); },
      stop(time) { this.end = time; },
    }),
  };
  const score = createScore(ctx, {});
  t.after(score.dispose);
  const update = state => score.update({ game: true, enabled: true, speed: 0, session: 1, ...state });
  return { started, requests, update, song, scoreTitles, GAME_LEVELS };
}

test("each official level has a distinct synchronized pair that responds to driving", async t => {
  const { started, requests, update, scoreTitles, GAME_LEVELS } = setup(t);
  const titles = new Set();
  for (const { theme } of GAME_LEVELS) {
    titles.add(scoreTitles[theme ?? "city"]);
    update({ theme });
    await flush();
    update({ theme });
    const [melody, rhythm] = started.slice(-2);
    assert.equal(melody.when, rhythm.when);
    assert.ok(melody.gain.value > 0);
    assert.equal(rhythm.gain.value, 0);
    update({ theme, speed: .27 });
    assert.ok(rhythm.gain.value > 0);
    update({ theme, speed: -.1, duck: true });
    assert.equal(rhythm.gain.value, 0);
    assert.equal(started.filter(s => !s.end).length, 2);
  }
  assert.ok(!titles.has(undefined));
  assert.equal(titles.size, GAME_LEVELS.length);
  assert.equal(requests.length, GAME_LEVELS.length * 2);
  assert.equal(new Set(requests).size, requests.length);
  await Promise.all(requests.map(url => {
    const path = new URL(url, "https://example.org/Parking-Inferno/").pathname;
    assert.ok(path.startsWith("/Parking-Inferno/audio/"));
    return access("public/" + url);
  }));
});

test("a stale decode cannot replace the current level's score", async t => {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const { update, started, requests } = setup(t, async url => {
    if (url.includes("/coast/")) await wait;
    return { url, duration: 60 };
  });
  update({ theme: "coast" });
  await flush();
  update({ theme: "desert" });
  release();
  await flush();
  update({ theme: "desert" });
  assert.deepEqual(started.map(s => s.buffer.url), ["./audio/desert/horizon.mp3", "./audio/desert/motion.mp3"]);
  assert.ok(requests.includes("./audio/coast/horizon.mp3"));
});

test("regional score starts on the downbeat after loading and restarts without refetching on retry", async t => {
  const { update, started, requests } = setup(t);
  const enter = (session, enabled) => update({ theme: "garage", session, enabled });
  enter(1, true);
  await flush();
  enter(1, false);
  assert.equal(started.length, 0);
  enter(1, true);
  assert.equal(started.length, 2);
  enter(2, false);
  assert.ok(started.every(source => source.end));
  enter(2, true);
  assert.equal(requests.length, 2);
  assert.equal(started.length, 4);
  assert.equal(started[2].buffer, started[0].buffer);
  assert.equal(started[2].when, started[3].when);
  assert.ok(started[2].gain.value > 0);
  assert.equal(started[3].gain.value, 0);
});
