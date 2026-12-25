import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, CAUSES, FEATURES, NONE, SAMPLE, caught, differs, init, result, shown, step, type State } from "../src/playgrounds/machine-learning-serving-and-skew/model.ts";

test("skew: the same model finds 68 in the test and 24 in the service", () => {
  assert.deepEqual(result(init()), { test: 68, live: 24 });
});
test("skew: repairing time zone and empty values brings it back", () => {
  let s: State = step(init(), { type: "cause", value: "zone" });
  assert.equal(result(s).live, 41);
  s = step(step(s, { type: "open", value: "age" }), { type: "cause", value: "empty" });
  assert.equal(result(s).live, 68);
});
test("skew: the window differs in every row and has no effect here", () => {
  assert.equal(differs("ratio"), 1);
  assert.equal(caught(ALL, { ...ALL, ratio: false }), 68);
});
test("skew: training on logged values makes the test tell the truth", () => {
  const s = step(init(), { type: "logged" });
  assert.deepEqual(result(s), { test: 47, live: 47 });
  assert.ok(result(s).live > caught(ALL, NONE));
});
test("skew: a wrong cause repairs nothing, and each input has one right cause", () => {
  const s = step(init(), { type: "cause", value: "round" });
  assert.deepEqual(s.fixed, NONE);
  for (const f of FEATURES) assert.equal(CAUSES[f].filter((c) => c.ok).length, 1);
  assert.equal(SAMPLE.filter((p) => shown(p, "age", true) !== shown(p, "age", false)).length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
