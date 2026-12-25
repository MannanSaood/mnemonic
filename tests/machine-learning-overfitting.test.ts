import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_DEGREE, PENALTIES, SIZES, TRAIN, at, best, fit, init, step, sweep } from "../src/playgrounds/machine-learning-overfitting/model.ts";

test("overfitting: the error on known points never rises with the degree", () => {
  for (const size of SIZES) {
    const rows = sweep(size, 0);
    for (let d = 1; d <= MAX_DEGREE; d++) assert.ok(rows[d].train <= rows[d - 1].train + 1e-6);
  }
});
test("overfitting: degree 11 hits all 12 points and is far worse than degree 2 on new ones", () => {
  const rows = sweep(12, 0);
  assert.ok(rows[11].train < 0.01);
  assert.equal(best(rows), 2);
  assert.equal(Math.round(rows[2].fresh), 20);
  assert.ok(rows[11].fresh > 400);
});
test("overfitting: more data or a small penalty calms the same curve", () => {
  assert.ok(sweep(60, 0)[11].fresh < 21);
  assert.ok(sweep(12, 0.03)[11].fresh < 25);
});
test("overfitting: a large penalty makes even known points worse", () => {
  assert.ok(sweep(12, 3)[2].train > sweep(12, 0)[2].train + 2);
  assert.deepEqual([...PENALTIES], [0, 0.03, 3]);
});
test("overfitting: a fit recovers a parabola exactly", () => {
  const pts = TRAIN[12].map((p) => ({ x: p.x, y: 3 + 2 * p.x + 5 * p.x * p.x }));
  assert.ok(Math.abs(at(fit(pts, 2, 0), 0.5) - 5.25) < 1e-9);
});
test("overfitting: the state remembers the degrees that were tried", () => {
  const s = step(step(init(), { type: "degree", value: 4 }), { type: "degree", value: 4 });
  assert.deepEqual(s.visited, [1, 4]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
