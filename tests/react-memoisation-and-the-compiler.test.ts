import { test } from "node:test";
import assert from "node:assert/strict";
import { added, init, revealed, rowsFor, step, type Action, type Setup, type State } from "../src/playgrounds/react-memoisation-and-the-compiler/model.ts";

const base: Setup = { fix: "none", extra: false, size: 200 };
/** Plays an update with the number of rows that React should render. */
const play = (s: State, what: "letter" | "sort", ms = 1): State => step(s, { type: "ran", what, rows: rowsFor(what, s.setup), ms });
const set = (value: Partial<Setup>): Action => ({ type: "setup", value });

test("react-memoisation-and-the-compiler: which fix skips the table", () => {
  const rows = (v: Partial<Setup>) => rowsFor("letter", { ...base, ...v });
  assert.deepEqual([rows({}), rows({ fix: "memo" }), rows({ fix: "stable" }), rows({ fix: "move" }), rows({ fix: "compiled" })], [200, 200, 0, 0, 0]);
  assert.deepEqual([rows({ fix: "stable", extra: true }), rows({ fix: "move", extra: true }), rows({ fix: "compiled", extra: true })], [200, 0, 0]);
  assert.equal(rowsFor("sort", { ...base, fix: "move" }), 200);
});

test("react-memoisation-and-the-compiler: the lines are counted from the code", () => {
  assert.deepEqual([added({ ...base, fix: "memo" }), added({ ...base, fix: "stable" }), added({ ...base, fix: "move" }), added({ ...base, fix: "compiled" })], [1, 2, 3, 0]);
});

test("react-memoisation-and-the-compiler: playing the challenges", () => {
  let s = play(init(), "letter", 40);
  assert.ok(!revealed(s));
  s = play(step(s, set({ fix: "memo" })), "letter", 41);
  assert.ok(revealed(s));
  s = play(step(s, set({ fix: "stable" })), "letter", 0.4);
  s = play(step(s, set({ extra: true })), "letter", 39);
  s = play(s, "sort");
  assert.ok(!s.done.includes("needed"));
  s = play(step(s, set({ size: 40 })), "sort");
  assert.equal(s.done.length, 4);
  assert.deepEqual([s.worst!.setup.fix, s.best!.setup.fix], ["memo", "stable"]);
});
