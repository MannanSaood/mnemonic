import { test } from "node:test";
import assert from "node:assert/strict";
import { RATES, get, init, loss, slope, step, walk } from "../src/playgrounds/machine-learning-gradient-descent/model.ts";

test("descent: in km the largest useful step takes 40 steps, the next one flies off", () => {
  assert.equal(walk("km", 0.025).path.length - 1, 40);
  assert.equal(walk("km", 0.05).end, "flew off");
  assert.equal(walk("km", 0.001).end, "walking");
});
test("descent: in metres every step size on the list flies off", () => {
  for (const r of RATES) assert.equal(walk("metres", r).end, "flew off");
});
test("descent: scaled inputs arrive in 5 steps, and a step can still be too large", () => {
  const w = walk("scaled", 0.4);
  assert.equal(w.end, "arrived");
  assert.equal(w.path.length - 1, 5);
  assert.equal(walk("scaled", 1.1).end, "flew off");
});
test("descent: the slope matches a tiny change, and all units reach the same lowest error", () => {
  const p = get("km"), h = 1e-5;
  const [g1, g2] = slope(p, [1, 2]);
  assert.ok(Math.abs((loss(p, [1 + h, 2]) - loss(p, [1 - h, 2])) / (2 * h) - g1) < 1e-3);
  assert.ok(Math.abs((loss(p, [1, 2 + h]) - loss(p, [1, 2 - h])) / (2 * h) - g2) < 1e-3);
  for (const u of ["metres", "scaled"] as const) assert.ok(Math.abs(get(u).low - p.low) < 1e-6);
});
test("descent: single steps and the walk agree", () => {
  let s = step(step(init(), { type: "unit", value: "scaled" }), { type: "rate", value: 0.4 });
  const all = step(s, { type: "run" });
  for (let i = 0; i < 9; i++) s = step(s, { type: "one" });
  assert.deepEqual(s.path, all.path);
  assert.deepEqual(s.runs, all.runs);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
