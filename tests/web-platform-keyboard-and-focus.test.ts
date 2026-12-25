import { test } from "node:test";
import assert from "node:assert/strict";
import { ROWS, finished, init, placeAfter, step, type Action, type State } from "../src/playgrounds/web-platform-keyboard-and-focus/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const del = (row: string): Action[] => [{ type: "ask", row }, { type: "answer", yes: true }];

test("keyboard-and-focus: without a word from the code, focus is lost after every answer", () => {
  let s = run(init(), { type: "ask", row: ROWS[0] });
  assert.equal(s.goal, null, "focus stays behind the dialog");
  s = run(s, { type: "answer", yes: true });
  assert.deepEqual([s.goal, s.lost], [null, 1]);
  s = run(s, ...del(ROWS[1]));
  assert.equal(finished(s), true);
  assert.equal(s.runs[0].lost, 2);
});

test("keyboard-and-focus: the row that moves up gets focus, then the last one, then the title", () => {
  assert.equal(placeAfter(ROWS, ROWS[1], true, "next"), ROWS[2]);
  assert.equal(placeAfter(ROWS, ROWS[4], true, "next"), ROWS[3]);
  assert.equal(placeAfter(["a"], "a", true, "next"), "heading");
  assert.equal(placeAfter(ROWS, ROWS[1], false, "next"), ROWS[1], "Cancel goes back");
});

test("keyboard-and-focus: good settings lose focus never", () => {
  const s = run(init(), { type: "set", change: { open: "cancel", keep: true, close: "next" } }, ...del(ROWS[0]), ...del(ROWS[1]));
  assert.deepEqual([s.lost, s.goal], [0, ROWS[2]]);
});

test("keyboard-and-focus: keys are counted for the run, and settings start a new one", () => {
  let s = run(init(), { type: "key" }, { type: "key" }, ...del(ROWS[0]), { type: "key" }, ...del(ROWS[3]));
  assert.equal(s.runs[0].keys, 3);
  assert.equal(run(s, { type: "key" }).keys, 3, "no counting after the end");
  s = run(s, { type: "set", change: { close: "top" } });
  assert.deepEqual([s.rows.length, s.keys, s.runs.length], [5, 0, 1]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
