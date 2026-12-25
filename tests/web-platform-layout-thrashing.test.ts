import { test } from "node:test";
import assert from "node:assert/strict";
import { calls, init, layoutsAt, step, type Plan, type Prop } from "../src/playgrounds/web-platform-layout-thrashing/model.ts";

const n = (plan: Plan, rows = 200, prop: Prop = "height") => layoutsAt(calls(plan, rows), prop).length;

test("layout-thrashing: the mixed loop needs one layout for each row", () => {
  assert.equal(n("mixed"), 200);
  assert.equal(n("mixed", 20), 20);
  assert.equal(layoutsAt(calls("mixed", 200), "height")[0], 2, "the first read is free");
});

test("layout-thrashing: grouped calls need one, in either order", () => {
  assert.equal(n("reads"), 1);
  assert.equal(n("writes"), 1);
  assert.deepEqual(layoutsAt(calls("reads", 3), "height"), [6], "at the end");
  assert.deepEqual(layoutsAt(calls("writes", 3), "height"), [3], "at the first read");
  assert.equal(calls("mixed", 200).length, calls("reads", 200).length);
});

test("layout-thrashing: a transform or a colour needs none", () => {
  assert.equal(n("mixed", 200, "transform"), 0);
  assert.equal(n("mixed", 200, "color"), 0);
});

test("layout-thrashing: runs are kept once for each setting", () => {
  let s = step(init(), { type: "ran", ms: 40 });
  s = step(s, { type: "ran", ms: 30 });
  assert.deepEqual(s.runs.map((r) => [r.layouts, r.ms]), [[200, 30]]);
  s = step(step(s, { type: "plan", plan: "reads" }), { type: "ran", ms: 1 });
  assert.equal(s.runs.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
