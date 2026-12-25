import { test } from "node:test";
import assert from "node:assert/strict";
import { FAULTS, LIFT, LOST, NONE, RATE, bins, budget, euro, init, learn, step, topHits } from "../src/playgrounds/machine-learning-probabilities-you-can-trust/model.ts";

test("trust: the guided numbers for balanced training", () => {
  const b = bins("balanced", NONE)[8];
  assert.deepEqual([b.n, Math.round(b.said * 100), Math.round(b.came * b.n)], [164, 84, 53]);
  assert.equal(euro(budget("balanced", NONE)), "€7.97 m");
  assert.equal(euro(LOST), "€1.64 m");
  assert.ok(Math.abs(RATE - 1 / 12) < 0.003);
});
test("trust: a shift of the odds repairs balanced training", () => {
  const x = learn("balanced");
  assert.deepEqual(x, { shift: -2.4, stretch: 1 });
  assert.ok(Math.abs(x.shift + Math.log(LIFT)) < 0.05);
  assert.equal(euro(budget("balanced", x)), "€1.65 m");
});
test("trust: a shift alone does not repair a model that is too sure", () => {
  const x = learn("sure");
  assert.equal(x.stretch, 0.45);
  assert.ok(Math.abs(budget("sure", x) / LOST - 1) < 0.05);
  const b = bins("sure", { shift: -0.6, stretch: 1 })[8];
  assert.ok(b.said - b.came > 0.2);
});
test("trust: corrections never change the order", () => {
  for (const f of FAULTS) for (const x of [NONE, learn(f), { shift: 1, stretch: 0.3 }]) assert.equal(topHits(f, x), 116);
});
test("trust: the state follows the sliders", () => {
  const s = step(step(init(), { type: "guess", value: "53" }), { type: "shift", value: -2.4 });
  assert.equal(s.moved, true);
  assert.deepEqual(step(s, { type: "fault", value: "sure" }).fix, NONE);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
