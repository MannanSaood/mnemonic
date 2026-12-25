import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS, START, STEPS, backward, forward, init, nudge, num, shown, step, type State } from "../src/playgrounds/machine-learning-backpropagation/model.ts";

test("backprop: the guided slopes", () => {
  const g = backward(START);
  assert.deepEqual(KEYS.map((k) => g[k]), [-6, -3, -12, -6]);
  assert.equal(forward(START).loss, 9);
  assert.match(shown(START, STEPS)[1].text, /−6 × 2 = −12/);
});
test("backprop: walking back agrees with a nudge, also for other weights", () => {
  for (const w of [START, { w1: -0.4, b1: 1.5, w2: 1.3, b2: -0.5 }, { w1: 2.2, b1: -1, w2: -0.7, b2: 3 }])
    for (const k of KEYS) assert.ok(Math.abs(nudge(w, k) - backward(w)[k]) < 0.02);
});
test("backprop: a shut bend stops the blame", () => {
  const g = backward({ ...START, b1: -4 });
  assert.equal(g.w1, 0); assert.equal(g.b1, 0); assert.equal(g.b2, -8);
});
test("backprop: with clearing the loss falls, without it swings", () => {
  const good = step(init(), { type: "learn", times: 20 });
  assert.ok(good.losses[20] < 0.01);
  const bad = step(step(init(), { type: "clear" }), { type: "learn", times: 20 });
  assert.ok(Math.max(...bad.losses.slice(5)) > 7);
});
test("backprop: walking back in steps, then a fresh start", () => {
  let s: State = init();
  for (let i = 0; i < 6; i++) s = step(s, { type: "back" });
  assert.equal(s.back, STEPS);
  assert.equal(s.revealed, true);
  assert.equal(num(-0.5), "−0.5");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
