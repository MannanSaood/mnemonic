import { test } from "node:test";
import assert from "node:assert/strict";
import { VERSIONS, count, init, revealed, runTest, step, type Action, type Check, type Find, type State } from "../src/playgrounds/react-testing-components/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const score = (f: Find, c: Check) => [count(f, c, "alarm"), count(f, c, "miss"), count(f, c, "look")];

test("react-testing-components: every test passes on the original", () => {
  for (const f of ["class", "testid", "text", "role"] as Find[]) for (const c of ["state", "screen"] as Check[]) assert.ok(runTest(f, c, VERSIONS.original).pass);
});

test("react-testing-components: false alarms, misses and updates", () => {
  assert.deepEqual(score("class", "state"), [3, 2, 0]);
  assert.deepEqual(score("class", "screen"), [1, 1, 0]);
  assert.deepEqual(score("testid", "screen"), [0, 1, 0]);
  assert.deepEqual(score("text", "screen"), [0, 1, 1]);
  assert.deepEqual(score("role", "screen"), [0, 0, 1]);
  assert.deepEqual(score("role", "state"), [2, 1, 1]);
});

test("react-testing-components: playing the challenges", () => {
  let s = go(init(), { type: "run" });
  assert.deepEqual(s.done, ["alarms", "div", "silent"]);
  assert.ok(revealed(s));
  s = go(s, { type: "find", value: "role" });
  assert.equal(s.ran, false);
  s = go(s, { type: "check", value: "screen" }, { type: "run" });
  assert.equal(s.done.length, 4);
});
