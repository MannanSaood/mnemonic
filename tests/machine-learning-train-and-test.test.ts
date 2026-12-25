import { test } from "node:test";
import assert from "node:assert/strict";
import { FUTURE, KNOWN, guess, held, init, pct, promise, real, step } from "../src/playgrounds/machine-learning-train-and-test/model.ts";

test("split: a random test promises 81%, next month delivers 74%", () => {
  assert.equal(pct(promise("random")), "81%");
  assert.equal(pct(real("later")), "74%");
});
test("split: the split that looks like the launch is close to it", () => {
  assert.ok(Math.abs(promise("time") - real("later")) < 0.02);
  assert.ok(Math.abs(promise("customer") - real("new")) < 0.02);
  assert.ok(promise("random") - real("new") > 0.25);
});
test("split: no test customer and no later week is in the training part", () => {
  const parts = (s: "time" | "customer") => [KNOWN.filter((v, i) => !held(s, v, i)), KNOWN.filter((v, i) => held(s, v, i))];
  const [trainT, testT] = parts("time"), [trainC, testC] = parts("customer");
  assert.ok(Math.max(...trainT.map((v) => v.week)) < Math.min(...testT.map((v) => v.week)));
  const known = new Set(trainC.map((v) => v.customer));
  assert.ok(testC.every((v) => !known.has(v.customer)));
  assert.ok(FUTURE.new.every((v) => v.customer >= 1000));
});
test("split: with a visit in the training data the model knows its neighbours", () => {
  const v = KNOWN[0], same = Array.from({ length: 5 }, () => ({ ...v, bought: true }));
  assert.equal(guess([...KNOWN.slice(100, 200), ...same], v), true);
});
test("split: launching needs a split", () => {
  assert.equal(step(init(), { type: "launch" }).launched.length, 0);
  const s = step(step(init(), { type: "split", value: "random" }), { type: "launch" });
  assert.deepEqual(s.launched, ["later"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
