import { test } from "node:test";
import assert from "node:assert/strict";
import { init, outcome, run, step, type Action, type Keep, type Loop, type State } from "../src/playgrounds/compilers-functions-and-closures/model.ts";

const seen = (keep: Keep, loop: Loop) => outcome({ keep, loop }).sends.map((s) => [s.index, s.count]);
const go = (s: State, ...a: Action[]) => a.reduce(step, s);

test("closures: one captured loop variable shows its last value to every callback", () => {
  assert.deepEqual(seen("variable", "one"), [[3, 1], [3, 2], [3, 3]]);
  assert.ok(outcome({ keep: "variable", loop: "one" }).sends.every((s) => s.job === null));
});

test("closures: a new variable per turn gives each callback its own, and sent stays shared", () => {
  assert.deepEqual(seen("variable", "each"), [[0, 1], [1, 2], [2, 3]]);
  const cells = run({ keep: "variable", loop: "each" }).at(-1)!.cells;
  assert.deepEqual(cells.map((c) => [c.name, c.closed, c.value]), [["i", true, 0], ["sent", true, 3], ["i", true, 1], ["i", true, 2]]);
});

test("closures: copies get the index right and the counter wrong", () => {
  for (const loop of ["one", "each"] as Loop[]) {
    assert.deepEqual(seen("value", loop), [[0, 1], [1, 1], [2, 1]]);
    const o = outcome({ keep: "value", loop });
    assert.deepEqual([o.rightJobs, o.rightCount], [true, false]);
  }
});

test("closures: stack positions read and overwrite another function's locals", () => {
  for (const loop of ["one", "each"] as Loop[]) {
    assert.deepEqual(seen("slot", loop), [[7, 513], [7, 514], [7, 515]]);
    assert.equal(outcome({ keep: "slot", loop }).damaged, true);
  }
  assert.equal(outcome({ keep: "variable", loop: "one" }).damaged, false);
});

test("closures: cells are open while the variable is on the stack and closed after", () => {
  const m = run({ keep: "variable", loop: "one" });
  assert.ok(m.find((x) => x.line === "after")!.cells.every((c) => !c.closed));
  assert.ok(m.find((x) => x.line === "return")!.cells.every((c) => c.closed));
  assert.equal(m.at(-1)!.cells.length, 2);
});

test("closures: the guided scenarios reach every goal", () => {
  let s = go(init(), { type: "run" });
  assert.deepEqual(s.goals, { none: true, stomp: false, copy: false, right: false });
  s = go(s, { type: "loop", loop: "each" }, { type: "run" });
  assert.equal(s.goals.right, true);
  s = go(s, { type: "keep", keep: "value" }, { type: "run" });
  assert.equal(s.goals.copy, true);
  s = go(s, { type: "keep", keep: "slot" }, { type: "run" });
  assert.equal(s.goals.stomp, true);
  assert.equal(Object.keys(s.tried).length, 4);
  let t = init();
  while (!t.finished) t = step(t, { type: "step" });
  assert.deepEqual(t, go(init(), { type: "run" }));
  assert.deepEqual(go(s, { type: "reset" }), init());
});
