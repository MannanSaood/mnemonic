import { test } from "node:test";
import assert from "node:assert/strict";
import { init, lineOf, simulate, step, USES, type Action, type State } from "../src/playgrounds/rust-processor-and-os-locks/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());

test("lock price: four locks of 16 bytes share a line", () => {
  assert.deepEqual([0, 1, 3, 4].map((s) => lineOf(s, "packed")), [0, 0, 0, 1]);
  assert.deepEqual([0, 1].map((s) => lineOf(s, "padded")), [0, 1]);
});

test("lock price: neighbours in one line pay about as much as the same lock", () => {
  const next = simulate({ layout: "packed", tenants: "next", hold: "short" });
  const same = simulate({ layout: "packed", tenants: "same", hold: "short" });
  assert.equal(next.sleep + next.spin, 0);
  assert.ok(next.fetch > 1.9 * USES);
  assert.ok(Math.abs(next.perUse - same.perUse) < 20);
});

test("lock price: a line each, or a distance, makes it cheap", () => {
  const own = simulate({ layout: "padded", tenants: "next", hold: "short" });
  assert.equal(own.here, 2 * USES);
  assert.equal(own.calls, 0);
  assert.equal(own.perUse, simulate({ layout: "packed", tenants: "far", hold: "short" }).perUse);
  assert.ok(simulate({ layout: "packed", tenants: "next", hold: "short" }).perUse > 3 * own.perUse);
});

test("lock price: long work under one lock means sleeping, whatever the layout", () => {
  for (const layout of ["packed", "padded"] as const) {
    const r = simulate({ layout, tenants: "same", hold: "long" });
    assert.ok(r.sleep > 1.9 * USES);
    assert.equal(r.calls, 2 * r.sleep);
    assert.ok(r.perUse > 20_000);
  }
});

test("lock price: the first run reveals the prediction, runs are kept once", () => {
  const s = run({ type: "predict", value: "no" }, { type: "run" }, { type: "run" }, { type: "set", value: { layout: "padded" } }, { type: "run" });
  assert.equal(s.revealed, true);
  assert.equal(s.runs.length, 2);
});
