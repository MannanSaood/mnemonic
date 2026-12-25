import { test } from "node:test";
import assert from "node:assert/strict";
import { IT, init, now, pairs, revealed, shares, softmax, step, words, type State } from "../src/playgrounds/machine-learning-attention-and-transformers/model.ts";

const pct = (s: State, i: number) => Math.round(now(s)[i] * 100);

test("attention: an empty query gives everyone the same share", () => {
  assert.ok(now(init()).every((v) => Math.abs(v - 1 / 9) < 1e-12));
});
test("attention: the query decides whether it means the disk or the job", () => {
  const a = step(init(), { type: "size", value: 4 });
  assert.equal(pct(a, 4), 94);
  assert.deepEqual(a.solved, ["small"]);
  const b = step(step(a, { type: "ending", value: "night" }), { type: "runs", value: 4 });
  assert.equal(pct(b, 1), 92);
  assert.deepEqual(b.solved, ["small", "night"]);
});
test("attention: asking for both gives a blend", () => {
  const s = step(step(init(), { type: "size", value: 4 }), { type: "runs", value: 4 });
  assert.deepEqual([pct(s, 1), pct(s, 4)], [56, 42]);
});
test("attention: looking back hides later words and the shares still add up to 1", () => {
  const w = shares(words("small"), { runs: 1, size: 1 }, IT, true);
  assert.equal(w[7], 0); assert.equal(w[8], 0);
  assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.deepEqual(softmax([1000, 1000]), [0.5, 0.5]);
});
test("attention: twice the length, four times the comparisons", () => {
  assert.equal(pairs(18), 4 * pairs(9));
  const s = step(init(), { type: "length", value: 1 });
  assert.equal(revealed(s), true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
