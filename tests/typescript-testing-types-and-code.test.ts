import { test } from "node:test";
import assert from "node:assert/strict";
import { BUGS, GUARDS, challengeDone, init, report, step, stopped, unitTestPasses, type Action, type Guard, type State } from "../src/playgrounds/typescript-testing-types-and-code/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("type tests: the unit test sees only the mistake that changes behaviour", () => {
  assert.ok(unitTestPasses(null));
  assert.deepEqual(BUGS.filter((b) => !unitTestPasses(b)), ["broadcast"]);
});

test("type tests: any and a promise too much both pass the assignability check, not the equality check", () => {
  assert.deepEqual(BUGS.filter((b) => report("assign", b)), ["wide"]);
  assert.deepEqual(BUGS.filter((b) => report("equal", b)), ["any", "wide", "extra"]);
  assert.deepEqual(BUGS.filter((b) => report("negative", b)), ["any"]);
});

test("type tests: unit plus equality is the only pair that stops everything", () => {
  const pairs = GUARDS.flatMap((a, i) => GUARDS.slice(i + 1).map((b): Guard[] => [a, b]));
  assert.deepEqual(pairs.filter((p) => BUGS.every((b) => stopped(p, b))), [["unit", "equal"]]);
});

test("type tests: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "test" }, { type: "bug", bug: "any" });
  assert.ok(s.revealed && !stopped(s.guards, "any"));
  s = run(s, { type: "guard", guard: "assign" }, ...BUGS.map((bug): Action => ({ type: "bug", bug })));
  assert.ok(challengeDone(s, "escape") && !challengeDone(s, "all"));
  s = run(s, { type: "guard", guard: "equal" }, { type: "guard", guard: "assign" });
  assert.ok(challengeDone(s, "all") && challengeDone(s, "two"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
