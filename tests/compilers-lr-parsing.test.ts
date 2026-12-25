import { test } from "node:test";
import assert from "node:assert/strict";
import { conflict, drive, init, step, type Action, type Driver, type Formula, type State } from "../src/playgrounds/compilers-lr-parsing/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const value = (f: Formula, d: Driver) => drive(f, d).stack[0].val;
const shift: Action = { type: "move", move: "shift" }, reduce: Action = { type: "move", move: "reduce" };

test("shift-reduce: each habit is right for some formulas", () => {
  assert.deepEqual([value("minus", "shift"), value("plus", "shift"), value("times", "shift")], [90, 150, 40]);
  assert.deepEqual([value("minus", "reduce"), value("plus", "reduce"), value("times", "reduce")], [50, 150, 2940]);
});

test("shift-reduce: comparing the operators is right for all", () => {
  assert.deepEqual([value("minus", "table"), value("plus", "table"), value("times", "table")], [50, 150, 40]);
  assert.equal(drive("minus", "table").stack[0].text, "((100 - 30) - 20)");
});

test("shift-reduce: there is exactly one choice in each formula", () => {
  for (const f of ["minus", "plus", "times"] as const) for (const d of ["shift", "reduce", "table"] as const) assert.equal(drive(f, d).log.filter((l) => l.choice).length, 1);
});

test("shift-reduce: impossible moves change nothing", () => {
  assert.deepEqual(step(init(), reduce).p, init().p);
});

test("shift-reduce: guided scenarios reach their goals", () => {
  let s = play(init(), { type: "drive", driver: "shift" });
  assert.equal(s.goals.ninety, true);
  s = play(s, { type: "again" }, shift, shift, shift);
  assert.equal(conflict(s.p), true);
  s = play(s, reduce, shift, shift, reduce);
  assert.equal(s.goals.fifty, true);
  s = play(s, { type: "formula", formula: "plus" }, { type: "drive", driver: "shift" }, { type: "drive", driver: "reduce" });
  assert.equal(s.goals.blind, true);
  assert.equal(s.goals.all, false);
  for (const formula of ["minus", "plus", "times"] as const) s = play(s, { type: "formula", formula }, { type: "drive", driver: "table" });
  assert.equal(s.goals.all, true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
