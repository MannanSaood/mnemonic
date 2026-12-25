import { test } from "node:test";
import assert from "node:assert/strict";
import { DO_NOTHING, badIn, cost, init, learn, learnedCost, rule, step } from "../src/playgrounds/machine-learning-rules-or-learning/model.ts";

test("rules: two conditions beat a model with 50 or 500 known answers", () => {
  const two = cost(rule(0b11, "all"));
  assert.equal(two.euros, 10_130);
  assert.equal(DO_NOTHING.euros, 17_900);
  assert.equal(badIn(50), 1);
  assert.ok(learnedCost(50)!.euros > two.euros * 1.5);
  assert.ok(learnedCost(500)!.euros > two.euros);
});
test("rules: with 50,000 answers the model beats every rule the reader can build", () => {
  const model = learnedCost(50_000)!.euros;
  for (let p = 1; p < 64; p++) for (const m of ["all", "any"] as const) assert.ok(cost(rule(p, m)).euros > model);
});
test("rules: no answers, no model", () => {
  assert.equal(learn([]), null);
  assert.equal(learnedCost(0), null);
});
test("rules: the state follows the buttons", () => {
  let s = step(init(), { type: "sign", i: 0 });
  s = step(s, { type: "sign", i: 1 });
  assert.equal(s.picked, 0b11);
  s = step(s, { type: "learn", n: 50 });
  assert.equal(step(s, { type: "guess", value: "rule" }).guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
