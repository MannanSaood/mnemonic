import { test } from "node:test";
import assert from "node:assert/strict";
import { PARTS, init, moveTo, score, step, trial, triedRole, type Action, type State } from "../src/playgrounds/web-platform-aria-with-care/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("aria-with-care: plain buttons do four of five, and all five with a state", () => {
  let s = run(init(), { type: "try" });
  assert.equal(s.runs[0].score, 4);
  s = run(s, { type: "part", part: "state" }, { type: "try" });
  assert.equal(s.runs[1].score, 5);
});

test("aria-with-care: the role alone makes it worse", () => {
  const s = run(init(), { type: "role", role: "tab" }, { type: "try" });
  assert.deepEqual([s.runs[0].kept, s.runs[0].score], [0, 1]);
  assert.equal(triedRole(s), true);
  assert.equal(run(s, { type: "predict", value: "worse" }).prediction, null);
});

test("aria-with-care: all five promises are needed", () => {
  let s = run(init(), { type: "role", role: "tab" });
  const seen: number[] = [];
  for (const part of PARTS) { s = run(s, { type: "part", part }); seen.push(score(s.set)); }
  assert.deepEqual(seen, [2, 3, 3, 3, 5]);
  assert.ok(trial(s.set).every((t) => t.ok));
});

test("aria-with-care: the keys go round", () => {
  assert.deepEqual([moveTo("ArrowRight", 2, 3), moveTo("ArrowLeft", 0, 3), moveTo("Home", 2, 3), moveTo("End", 0, 3), moveTo("a", 0, 3)], [0, 2, 0, 2, null]);
  assert.deepEqual(run(init(), { type: "try" }, { type: "reset" }), init());
});
