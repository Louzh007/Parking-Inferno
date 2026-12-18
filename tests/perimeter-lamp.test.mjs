import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { build } from "esbuild";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

test("perimeter lamps keep the original footprint and both lenses at less than 1,000 triangles", async () => {
  const result = await build({ entryPoints: ["src/components/parking/perimeterLamp.ts"],
    bundle: true, format: "cjs", platform: "node", write: false });
  const module = { exports: {} };
  new Function("module", result.outputFiles[0].text)(module);
  const { frame, lenses } = module.exports.perimeterLamp();
  assert.ok((frame.index.count + lenses.index.count) / 3 < 1000);

  const bytes = await readFile("public/models/parking-streetlamp.glb");
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const original = scene.children.find(child => child.material.name === "Warm opal lens");
  frame.computeBoundingBox();
  function compare(actual, reference) {
    assert.ok(actual.min.distanceTo(reference.min) < .001);
    assert.ok(actual.max.distanceTo(reference.max) < .001);
  }
  compare(frame.boundingBox, new Box3().setFromObject(scene));
  function lensBox(geometry, side) {
    const points = geometry.getAttribute("position");
    const box = new Box3();
    for (let i = 0; i < points.count; i++) {
      if (Math.sign(points.getX(i)) === side) box.expandByPoint(new Vector3().fromBufferAttribute(points, i));
    }
    return box;
  }
  for (const side of [-1, 1]) compare(lensBox(lenses, side), lensBox(original.geometry, side));
});
