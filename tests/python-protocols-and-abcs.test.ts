import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, init, outcome, revealed, step, tally, type Action, type Config, type State,
} from "../src/playgrounds/python-protocols-and-abcs/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const cfg = (c: Partial<Config>): Config => ({ style: "duck", checker: false, guard: false, ...c });

test("python-protocols-and-abcs: duck typing fails at the call, whatever else is switched on", () => {
  for (const checker of [false, true]) for (const guard of [false, true]) {
    assert.deepEqual(tally(cfg({ checker, guard })), { ci: 0, startup: 0, lost: 2, refused: 0 });
  }
});

test("python-protocols-and-abcs: scenario, an ABC stops the missing method at creation but not the wrong signature", () => {
  const s = run(init(), { type: "guess", guess: "create" }, { type: "style", style: "abc" });
  assert.ok(revealed(s));
  assert.equal(outcome("pager", s.config).stop, "create");
  assert.equal(outcome("sms", s.config).stop, "call");
  assert.equal(outcome("sms", { ...s.config, guard: true }).stop, "call");
  assert.ok(CHALLENGES[1].met(s.runs));
});

test("python-protocols-and-abcs: scenario, a Protocol without a checker catches nothing", () => {
  const s = run(init(), { type: "style", style: "protocol" });
  assert.equal(tally(s.config).lost, 2);
  assert.ok(CHALLENGES[0].met(s.runs) && !CHALLENGES[0].met(init().runs));
  assert.equal(outcome("pager", { ...s.config, guard: true }).stop, "guard");
  assert.equal(outcome("sms", { ...s.config, guard: true }).stop, "call");
});

test("python-protocols-and-abcs: scenario, a Protocol with a checker catches both bugs and accepts the vendor class", () => {
  const s = run(init(), { type: "style", style: "protocol" }, { type: "checker" });
  assert.deepEqual(tally(s.config), { ci: 2, startup: 0, lost: 0, refused: 0 });
  assert.ok(CHALLENGES[2].met(s.runs));
});

test("python-protocols-and-abcs: an ABC refuses a correct class that does not inherit from it", () => {
  assert.equal(outcome("vendor", cfg({ style: "abc", guard: true })).refusedGood, true);
  assert.equal(outcome("vendor", cfg({ style: "abc", checker: true })).stop, "ci");
  assert.equal(outcome("vendor", cfg({ style: "abc" })).stop, null, "with no check at all it simply works");
});

test("python-protocols-and-abcs: the guard is unavailable for duck typing, and reset restores", () => {
  const s = run(init(), { type: "guard" });
  assert.equal(s.config.guard, false);
  assert.deepEqual(run(s, { type: "style", style: "abc" }, { type: "day", day: 500 }, { type: "reset" }), init());
});
