import { test } from "node:test";
import assert from "node:assert/strict";
import { FRESH, MAX, TRAIN, ask, bestCount, bestStump, init, leftOver, miss, say, step } from "../src/playgrounds/machine-learning-trees-and-boosting/model.ts";

test("boosting: the best question beats every other single question on the known day", () => {
  const left = leftOver([]), best = bestStump(left), sq = (cut: number) => TRAIN.reduce((n, p, i) => n + (left[i] - say(ask(cut, left), p.x)) ** 2, 0);
  for (let cut = 0.5; cut < 24; cut += 0.5) assert.ok(sq(best.cut) <= sq(cut) + 1e-9);
});
test("boosting: the error on the known day never rises", () => {
  const s = step(init(), { type: "add", n: 150 });
  for (let i = 1; i < s.scores.length; i++) assert.ok(s.scores[i].train <= s.scores[i - 1].train + 1e-9);
});
test("boosting: on new days it falls and then rises", () => {
  const s = step(init(), { type: "add", n: MAX - 1 }), at = (n: number) => s.scores[n - 1].fresh.toFixed(1);
  assert.deepEqual([at(1), at(20), at(400)], ["16.2", "12.4", "13.9"]);
  assert.equal(bestCount(s.scores), 20);
});
test("boosting: running scores agree with a fresh calculation", () => {
  const s = step(step(init(), { type: "best" }), { type: "add", n: 30 });
  assert.equal(s.trees.length, 31);
  assert.ok(Math.abs(miss(s.trees, FRESH) - s.scores[30].fresh) < 1e-9);
  assert.ok(Math.abs(miss(s.trees, TRAIN) - s.scores[30].train) < 1e-9);
});
test("boosting: a new first question starts again, and the number of trees is limited", () => {
  const s = step(step(init(), { type: "add", n: 100 }), { type: "cut", value: 17 });
  assert.equal(s.trees.length, 1);
  assert.equal(step(step(init(), { type: "add", n: 390 }), { type: "add", n: 100 }).trees.length, MAX);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
