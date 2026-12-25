import { test } from "node:test";
import assert from "node:assert/strict";
import { check, init, machines, smallest, step, storedTb, type Action, type Design, type State } from "../src/playgrounds/reliability-capacity-design-nalsd/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const design = (d: Partial<Design> = {}): Design => ({ zones: 3, perZone: 7, cache: false, days: 90, ...d });
const pct = (n: number) => Math.round(n * 100);

test("capacity: 86% on a normal evening is 121% when a zone is gone", () => {
  assert.deepEqual([pct(check(design(), "peak").max), pct(check(design(), "zone").max)], [86, 121]);
  assert.equal(check(design(), "zone").worst, "ops");
});

test("capacity: a round 20% on top does not survive a lost zone, nine per zone does", () => {
  assert.equal(smallest(design(), "peak"), 6);
  assert.equal(pct(check(design({ perZone: 8 }), "zone").max), 106);
  assert.deepEqual([smallest(design(), "zone"), pct(check(design({ perZone: 9 }), "zone").max)], [9, 94]);
});

test("capacity: relieving one resource hands the limit to the next", () => {
  const steps = [design(), design({ cache: true }), design({ cache: true, days: 30 })];
  assert.deepEqual(steps.map((d) => smallest(d, "zone")), [9, 6, 4]);
  assert.deepEqual(steps.map((d) => check(d, "zone").worst), ["ops", "space", "requests"]);
  assert.equal(smallest(design({ days: 30 }), "zone"), 9, "fewer days alone change nothing");
  assert.ok(steps.every((d) => check(d, "zone").load.network < 0.1));
  assert.ok(Math.abs(storedTb(90) - 23.328) < 1e-9);
});

test("capacity: two zones need a full spare set, three need half as much again", () => {
  const total = (zones: Design["zones"]) => zones * smallest(design({ zones, cache: true, days: 30 }), "zone");
  assert.deepEqual([total(2), total(3), total(4)], [14, 12, 12]);
});

test("capacity: a design that needs its cache fails when the cache is empty", () => {
  const d = design({ cache: true, days: 30, perZone: 4 });
  assert.ok(check(d, "zone").ok);
  assert.equal(pct(check(d, "cold").max), 150);
  assert.ok(check(design({ cache: true, perZone: 6 }), "cold").ok, "six per zone survive a cold start");
});

test("capacity: the guided path", () => {
  let s = run(init(), { type: "predict", value: "tight" }, { type: "moment", value: "zone" });
  assert.equal(run(s, { type: "predict", value: "over" }).prediction, "tight");
  assert.equal(s.survived.length, 0);
  s = run(s, { type: "design", set: { perZone: 9 } }, { type: "design", set: { cache: true } }, { type: "design", set: { perZone: 6 } }, { type: "design", set: { days: 30 } }, { type: "design", set: { perZone: 4 } });
  assert.equal(machines(s.design), 12);
  assert.equal(s.survived[0].total, 12);
  assert.equal(s.survived[0].limit, "requests");
  assert.equal(run(s, { type: "design", set: { perZone: 0 } }).design.perZone, 1);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
