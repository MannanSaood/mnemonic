import { test } from "node:test";
import assert from "node:assert/strict";
import { ROWS, init, result, step, type Action, type Call, type State } from "../src/playgrounds/api-design-compatible-changes/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const all = (call: Call): Action[] => ROWS.flatMap((r) => (["in", "out"] as const).map((dir): Action => ({ type: "mark", row: r.id, dir, call })));

test("compatible: a new value is safe in a request and stops the old app in a reply", () => {
  const s = run(init(), { type: "mark", row: "value", dir: "in", call: "safe" }, { type: "mark", row: "value", dir: "out", call: "safe" }, { type: "release" });
  const r = result(s);
  assert.deepEqual(r.list.map((o) => o.truth), ["safe", "breaks"]);
  assert.equal(r.stopped, 1);
});
test("compatible: for the strict client every row flips with the direction", () => {
  const r = result(run(init(), ...all("safe"), { type: "release" }));
  assert.deepEqual([r.flips, r.stopped, r.right], [6, 6, 6]);
});
test("compatible: a tolerant client forgives additions and nothing else", () => {
  const s = run(init(), ...all("safe"), { type: "client", value: "tolerant" }, { type: "release" });
  assert.deepEqual([result(s).flips, result(s).stopped], [4, 4]);
  assert.equal(result(run(init(), ...all("breaks"), { type: "release" })).held, 6);
});
test("compatible: nothing sorted, nothing released", () => {
  assert.equal(step(init(), { type: "release" }).released, false);
  assert.deepEqual(run(init(), ...all("safe"), { type: "reset" }), init());
});
