import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPick, diffs, init, leaked, step, type Action, type Line, type State } from "../src/playgrounds/git-the-three-trees/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const on = (type: "edit" | "add" | "unstage" | "restore", line: Line = 0): Action => ({ type, line });
const commit = (all = false): Action => ({ type: "commit", all });
const lines = (s: State) => diffs(s).map((d) => d.lines.map((l) => l.plus));

test("three trees: a commit holds the line as it was when it was added", () => {
  const staged = run(init(), on("edit"), on("add"), on("edit"));
  assert.deepEqual(lines(staged), [["retries: 4"], ["retries: 5"], ["retries: 4"]]); // as real git prints
  const s = step(staged, commit());
  assert.equal(s.head[0], 1);
  assert.deepEqual(s.surprise, { committed: "retries: 5", edited: "retries: 4" });
  assert.deepEqual(lines(s), [["retries: 4"], [], ["retries: 4"]]);
});

test("three trees: two of four changes go in, the rest stays in the files", () => {
  const all = ([0, 1, 2, 3] as Line[]).map((i) => on("edit", i));
  const s = run(init(), ...all, on("add", 0), on("add", 1), commit());
  assert.ok(cleanPick(s));
  assert.equal(leaked(s), false);
  const a = run(init(), ...all, commit(true));
  assert.equal(a.commits[0].changed.length, 4);
  assert.ok(leaked(a));
});

test("three trees: unstage leaves the file alone, restore overwrites it", () => {
  const s = run(init(), on("edit"), on("add"), on("unstage"));
  assert.deepEqual([s.files[0], s.index[0]], [1, 0]);
  assert.equal(step(s, on("restore")).files[0], 0);
});

test("three trees: nothing staged gives no commit; reset", () => {
  assert.equal(run(init(), on("edit"), commit()).commits.length, 0);
  assert.deepEqual(run(init(), on("edit"), commit(true), { type: "reset" }), init());
});
