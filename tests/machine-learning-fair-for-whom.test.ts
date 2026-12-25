import { test } from "node:test";
import assert from "node:assert/strict";
import { fair, init, outcome, people, solutions, step, type State } from "../src/playgrounds/machine-learning-fair-for-whom/model.ts";

const pct = (v: number) => Math.round(v * 100);

test("fair: one line at 70% helps good payers in one group far more", () => {
  const a = outcome("north", 14, false), b = outcome("south", 14, false);
  assert.deepEqual([pct(a.good), pct(b.good)], [81, 50]);
  assert.deepEqual([pct(a.approved), pct(b.approved)], [75, 40]);
});
test("fair: lines at 80 and 65 give equal shares and give up the same line", () => {
  const f = fair({ north: 16, south: 13 }, false);
  assert.deepEqual([f.line, f.approved, f.good], [false, true, true]);
  assert.ok(f.money > 0);
});
test("fair: no pair of lines meets all rules when the groups differ", () => {
  assert.deepEqual(solutions(false), []);
});
test("fair: with equal base rates one line meets all of them", () => {
  assert.ok(solutions(true).some((l) => l.north === 14 && l.south === 14));
});
test("fair: approving everybody is equal and loses money", () => {
  const f = fair({ north: 0, south: 0 }, false);
  assert.deepEqual([f.line, f.approved, f.good], [true, true, true]);
  assert.ok(f.money < 0);
  assert.ok(Math.abs(people("south", false).reduce((a, b) => a + b, 0) - 1000) < 1e-6);
});
test("fair: the state remembers which rules have held", () => {
  let s: State = step(init(), { type: "both", value: 14 });
  assert.deepEqual(s.met, ["line"]);
  s = step(step(s, { type: "line", group: "north", value: 16 }), { type: "line", group: "south", value: 13 });
  assert.deepEqual(s.met, ["line", "approved", "good"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
