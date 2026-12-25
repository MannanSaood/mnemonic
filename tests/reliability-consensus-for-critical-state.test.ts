import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeDone, init, outcome, step, survivesAny, type Layout } from "../src/playgrounds/reliability-consensus-for-critical-state/model.ts";

test("placement: 3 + 2 stops when the larger region is lost", () => {
  const l: Layout = [3, 2, 0];
  assert.equal(outcome(l, 0).writes, false);
  assert.equal(outcome(l, 1).writes, true);
  assert.equal(outcome(l, null).ms, 1);
});

test("placement: no layout in two regions survives both losses", () => {
  for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) if (a + b) assert.ok(!survivesAny([a, b, 0]), `${a}+${b}`);
});

test("placement: 2 + 2 + 1 survives any region, at 25 ms, 90 ms without Dublin", () => {
  const l: Layout = [2, 2, 1];
  assert.ok(survivesAny(l));
  assert.equal(outcome(l, null).ms, 25);
  assert.equal(outcome(l, 1).ms, 90);
  assert.deepEqual([outcome(l, 0).ms, outcome(l, 0).leader], [75, 1]);
});

test("placement: actions, limits, challenges and reset", () => {
  let s = step(step(init(), { type: "predict", value: "no" }), { type: "down", region: 0 });
  assert.ok(s.started && !challengeDone(s, "any"));
  s = step(s, { type: "down", region: null });
  s = step(step(s, { type: "remove", region: 0 }), { type: "add", region: 2 });
  assert.deepEqual(s.layout, [2, 2, 1]);
  assert.ok(challengeDone(s, "fast") && !challengeDone(s, "small"));
  s = step(step(s, { type: "remove", region: 0 }), { type: "remove", region: 1 });
  assert.ok(challengeDone(s, "small"));
  s = step(step(s, { type: "remove", region: 0 }), { type: "remove", region: 1 });
  assert.equal(step(s, { type: "remove", region: 2 }), s, "one member stays");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
