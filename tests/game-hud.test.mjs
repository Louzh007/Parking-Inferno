import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const source = await build({
  entryPoints: ["src/components/ui/GameHUD.tsx"],
  bundle: true, platform: "node", format: "cjs", packages: "external",
  write: false, loader: { ".css": "empty" }, define: { "import.meta.env.BASE_URL": '"/"' },
});
const module = { exports: {} };
new Function("module", "require", source.outputFiles[0].text)(module, createRequire(import.meta.url));
const { GameHUD } = module.exports;

const none = { noHit: false, bonusStar: false, cockpit: false };
const full = { noHit: true, bonusStar: true, cockpit: true };

function win({ achievedThisRun, merged = achievedThisRun, newlyLit = none, custom = false }) {
  return renderToStaticMarkup(createElement(GameHUD, {
    gameResult: "win", collisionCount: achievedThisRun.noHit ? 0 : 1, wallet: 3000,
    winText: "停车完成", winSubText: "", loseText: "失败", loseSubText: "", remainingTime: 30, timeLimitSec: 60,
    isCustomLevel: custom, hasBonusStar: !custom, totalLevels: 1, currentLevelIndex: 0,
    winStarSummary: { merged: { passed: true, ...merged }, achievedThisRun, newlyLit },
  }));
}

test("the score badge reflects this run even after a previous three-star win", () => {
  const html = win({ achievedThisRun: none, merged: full });
  assert.match(html, /累计成就 3\/3/);
  assert.match(html, /本局获得 0 颗星（共 3 颗）/);
  assert.match(html, /稳健入库/);
  assert.doesNotMatch(html, /人车合一|NEW/);
});

test("only newly earned campaign achievements are highlighted", () => {
  const html = win({ achievedThisRun: full, newlyLit: { ...none, cockpit: true } });
  assert.match(html, /人车合一/);
  assert.match(html, /本局获得 3 颗星（共 3 颗）/);
  assert.equal(html.match(/NEW/g)?.length, 1);
});

test("starless custom maps show exactly two goals without campaign highlights", () => {
  const flags = { ...full, bonusStar: false };
  const html = win({ achievedThisRun: flags, newlyLit: flags, custom: true });
  assert.match(html, /本局成就 2\/2/);
  assert.match(html, /本局获得 2 颗星（共 2 颗）/);
  assert.match(html, /完美入库/);
  assert.doesNotMatch(html, /收集吉星|人车合一|累计成就|NEW/);
});

test("in-game HUD shows collision count against the level collision limit", () => {
  const html = renderToStaticMarkup(createElement(GameHUD, {
    gameResult: null, collisionCount: 1, maxCollisions: 3, wallet: 2000, difficultyStars: 2,
    winText: "", winSubText: "", loseText: "", loseSubText: "", remainingTime: 45, timeLimitSec: 60,
    currentLevel: 3, totalLevels: 7, currentLevelIndex: 2, maxUnlockedLevelIndex: 2,
    onRetry: () => {}, onNextLevel: () => {}, onExit: () => {}, onSelectLevel: () => {}, isLastLevel: false,
  }));
  assert.match(html, /碰撞<\/span><strong class="game-hud-collision-warning">1\/3<\/strong>/);
});
