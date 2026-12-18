import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const source = await build({
  entryPoints: ["src/components/parking/vehicleContacts.ts"],
  bundle: true, format: "esm", write: false,
});
const { createVehicleContacts } = await import(
  "data:text/javascript;base64," + Buffer.from(source.outputFiles[0].contents).toString("base64")
);
const origin = { x: 0, z: 0 };

test("wheel speed distinguishes rest, scrapes and damage in both directions", () => {
  for (const body of [undefined, 0]) {
    for (const sign of [-1, 1]) {
      for (const [speed, expected] of [[0, null], [.009, null], [.01, "scrape"],
        [.05, "scrape"], [.051, "impact"]]) {
        assert.equal(createVehicleContacts().record(origin, speed * sign, body), expected);
      }
    }
  }
});

test("fixed barriers score once across prediction, physics and sustained throttle", () => {
  const contacts = createVehicleContacts();
  assert.equal(contacts.record(origin, .3), "impact");
  assert.equal(contacts.record(origin, .3), null);
  for (let step = 0; step < 120; step++) {
    contacts.beginStep({ x: -.115, z: 0 }, .012);
    assert.equal(contacts.record(origin, .012), null);
  }
  contacts.beginStep(origin, -.012);
  contacts.beginStep({ x: -.01, z: 0 }, .02);
  assert.equal(contacts.record(origin, .02), "scrape");
  contacts.beginStep({ x: 0, z: 1 }, .2);
  assert.equal(contacts.record({ x: 0, z: 1 }, .2), "impact");
});

test("multiple manifolds on a movable obstacle only score once per step", () => {
  const contacts = createVehicleContacts();
  contacts.beginStep(origin, .02);
  assert.equal(contacts.record(origin, .02, 0), "scrape");
  assert.equal(contacts.record(origin, .02, 0), null);
  assert.equal(contacts.record(origin, .02, 1), "scrape");
  contacts.beginStep({ x: .5, z: 0 }, -.2);
  assert.equal(contacts.record(origin, -.2, 0), "impact");
});
