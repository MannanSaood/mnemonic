import { test } from "node:test";
import assert from "node:assert/strict";
import { best, error, init, normalMiss, points, predict, step } from "../src/playgrounds/machine-learning-learning-as-fitting/model.ts";

test("fitting: one odd delivery pulls the squared line and hardly moves the absolute one", () => {
  const sq = best(points(true), "squared"), abs = best(points(true), "absolute");
  assert.equal(predict(sq, 8), 75);
  assert.equal(predict(abs, 8), 55);
  assert.equal(normalMiss(sq).toFixed(1), "10.1");
  assert.ok(normalMiss(abs) < 3.5);
});
test("fitting: without it, both agree within a minute", () => {
  assert.ok(Math.abs(predict(best(points(false), "squared"), 8) - predict(best(points(false), "absolute"), 8)) <= 1);
});
test("fitting: a costly delay raises the promise", () => {
  const plain = best(points(false), "absolute"), careful = best(points(false), "late");
  for (const km of [2, 4, 8]) assert.ok(predict(careful, km) > predict(plain, km));
  assert.equal(predict(careful, 8), 56);
});
test("fitting: the button finds the lowest error and records it", () => {
  let s = step(init(), { type: "odd" });
  s = step(s, { type: "fit" });
  assert.deepEqual(s.fitted, ["squared+odd"]);
  const low = error(s.line, points(true), "squared");
  for (const base of [0, 10, 40]) for (const perKm of [0, 5, 15]) assert.ok(error({ base, perKm }, points(true), "squared") >= low);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
