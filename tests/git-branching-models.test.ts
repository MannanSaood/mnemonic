import { test } from "node:test";
import assert from "node:assert/strict";
import { init, quarter, route, step, type Action, type State } from "../src/playgrounds/git-branching-models/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("branches: half the life means twice the merges and half the conflicts", () => {
  const long = quarter(8, 10), short = quarter(8, 5);
  assert.equal(short.merges, long.merges * 2);
  assert.equal(short.conflicts, long.conflicts / 2);
  assert.ok(short.perMerge < long.perMerge / 3);
});

test("branches: twice the people, about four times the conflicts", () => {
  const f = quarter(16, 10).conflicts / quarter(8, 10).conflicts;
  assert.ok(f > 3.9 && f < 4.5, String(f));
});

test("branches: the layout has to fit the versions in use", () => {
  assert.ok(route("main", 0).fits && !route("main", 2).fits);
  assert.ok(route("release", 2).fits && !route("release", 0).fits);
  assert.ok(!route("five", 0).fits);
});

test("branches: runs are kept for comparison; reset", () => {
  const s = run(init(), { type: "run" }, { type: "life", value: 1 }, { type: "run" }, { type: "run" });
  assert.deepEqual(s.runs.map((r) => r.life), [1, 10]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
