import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_DAYS, canRetire, init, missing, missingIfBack, step, type Action, type State } from "../src/playgrounds/system-design-splitting-the-monolith/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const day: Action = { type: "day" }, back: Action = { type: "back" }, fix: Action = { type: "fix" };
const reads = (value: "shop" | "compare" | "service"): Action => ({ type: "reads", value });
const writes = (value: "shop" | "service" | "both"): Action => ({ type: "writes", value });
const days = (n: number) => Array<Action>(n).fill(day);

test("splitting: everything moved at once breaks on day 4, and going back loses three days (the predict answer)", () => {
  const s = run(init(), reads("service"), writes("service"), ...days(4));
  assert.equal(s.load, "down");
  assert.deepEqual([s.failed, s.wrongShown, missing(s), missingIfBack(s)], [1200, 36, 0, 600]);
  assert.equal(s.revealed, false);
  const t = run(s, back);
  assert.deepEqual([missing(t), t.worstMissing, t.revealed, t.load], [600, 600, true, "fixed"]);
});

test("splitting: the same failure with copying back loses nothing", () => {
  const s = run(init(), reads("service"), writes("both"), ...days(4), back);
  assert.deepEqual([s.failed, missing(s), s.worstMissing, s.revealed], [1200, 0, 0, true]);
});

test("splitting: comparing finds the rounding before a customer does, and cannot find the overload", () => {
  const s = run(init(), reads("compare"), day);
  assert.deepEqual([s.rounding, s.wrongShown], ["found", 0]);
  const t = run(s, fix, ...days(5));
  assert.equal(t.load, "hidden");
  const u = run(t, writes("both"), ...days(4));
  assert.deepEqual([u.load, u.failed], ["down", 200], "reads still come from the shop, so only the writes fail");
});

test("splitting: new writes with old reads hide the new invoices at once", () => {
  const s = run(init(), writes("service"), day);
  assert.equal(missing(s), 200);
  assert.equal(missing(run(s, reads("service"))), 0);
});

test("splitting: a clean move ends with the old code retired, no wrong amount and nothing missing", () => {
  let s = run(init(), reads("compare"), day, fix, reads("service"), day, writes("both"), ...days(4));
  assert.equal(canRetire(s), false);
  s = run(s, back, reads("service"), writes("both"), day);
  assert.ok(canRetire(s));
  s = run(s, { type: "retire" });
  assert.deepEqual([s.retired, s.wrongShown, s.worstMissing], [true, 0, 0]);
  assert.equal(run(s, day), s, "retired is final");
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("splitting: guards", () => {
  assert.equal(run(init(), back).wentBack, 0);
  assert.equal(run(init(), fix).rounding, "hidden");
  assert.equal(run(init(), { type: "retire" }).retired, false);
  assert.equal(run(init(), ...days(30)).days.length, MAX_DAYS);
  const s = run(init(), { type: "predict", value: "missing" });
  assert.equal(s.prediction, "missing");
});
