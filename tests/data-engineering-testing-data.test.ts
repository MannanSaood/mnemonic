import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKS, DAYS, GOOD, init, result, step, type Action, type Mode, type State } from "../src/playgrounds/data-engineering-testing-data/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const every = (value: Mode, ...skip: string[]): Action[] => CHECKS.filter((c) => !skip.includes(c.id)).map((c) => ({ type: "mode", check: c.id, value }));

test("testing data: a normal day passes every check", () => {
  for (const c of CHECKS) assert.deepEqual(c.failing(GOOD), [], c.name);
});
test("testing data: four cheap checks find four of five days, each by one check", () => {
  const r = result(run(init(), { type: "run" }));
  assert.deepEqual(r.days, { double: "stopped", empty: "stopped", word: "stopped", link: "stopped", half: "unseen" });
  for (const d of DAYS.slice(0, 4)) assert.equal(CHECKS.filter((c) => c.cheap && c.failing(d.change(GOOD)).length).length, 1);
});
test("testing data: a row count finds the last one, with a few late days", () => {
  const r = result(run(init(), { type: "run" }, { type: "mode", check: "count", value: "stop" }));
  assert.equal(r.through, 0);
  assert.equal(r.late, 2);
});
test("testing data: a noisy check makes the team ignore the good ones", () => {
  const quiet = run(init(), { type: "run" }, ...every("warn", "same"), { type: "reads", value: 10 });
  assert.equal(result(quiet).ignored, false);
  assert.equal(result(quiet).through, 0);
  const noisy = result(step(quiet, { type: "mode", check: "same", value: "warn" }));
  assert.equal(noisy.ignored, true);
  assert.equal(noisy.through, 5);
  assert.deepEqual(step(quiet, { type: "reset" }), init());
});
