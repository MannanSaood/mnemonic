import { test } from "node:test";
import assert from "node:assert/strict";
import { LAST, LAYERS, POINTS, UNITS, collapse, init, revealed, right, score, step, trained, weights } from "../src/playgrounds/machine-learning-neural-networks/model.ts";

const result = (u: 1 | 2 | 3 | 6, l: 1 | 2 | 4, bend: boolean) => right(trained(u, l, bend)[LAST], bend);

test("network: without the bend every size ends as the same line", () => {
  for (const l of LAYERS) for (const u of UNITS) assert.equal(result(u, l, false), 78);
});
test("network: a net without bends equals one weighted sum everywhere", () => {
  const net = trained(6, 4, false)[LAST], [a, b, c] = collapse(net);
  for (const p of POINTS) assert.ok(Math.abs(score(net, p.x, p.y, false) - (a * p.x + b * p.y + c)) < 1e-9);
  assert.equal(weights(net), 151);
});
test("network: with the bend three units enclose the middle", () => {
  assert.deepEqual([1, 2, 3, 6].map((u) => result(u as 1, 1, true)), [92, 113, 120, 120]);
});
test("network: more layers do not rescue a layer of one unit", () => {
  assert.ok(result(1, 4, true) < 100);
});
test("network: the prediction opens after the deep net without bends", () => {
  let s = step(step(init(), { type: "units", value: 6 }), { type: "layers", value: 4 });
  assert.equal(revealed(s), false);
  s = step(s, { type: "bend" });
  assert.equal(revealed(s), true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
