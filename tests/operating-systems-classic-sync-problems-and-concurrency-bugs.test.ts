import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUGS, RIGHT, TOOLS, allowed, count, init, orders, solved, step, world, wrong,
  type Action, type State,
} from "../src/playgrounds/operating-systems-classic-sync-problems-and-concurrency-bugs/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const go = (s: State, ...who: (0 | 1)[]) => who.reduce((x, w) => step(x, { type: "step", who: w }), s);

test("the worker is faster than the starter, and the row stays at running", () => {
  const s = go(init(), 1, 1, 0, 0);
  assert.equal(world(s.bug, s.done).row, "running");
  assert.equal(wrong(s.bug, s.done), true);
  assert.equal(wrong("export", [0, 0, 1, 1]), false);
});

test("a lock round each side does not cure the export", () => {
  assert.deepEqual(count("export", "none"), { all: 6, bad: 3 });
  assert.deepEqual(count("export", "lock"), { all: 2, bad: 1 });
  assert.deepEqual(count("export", "wait"), { all: 3, bad: 0 });
});

test("a lock cures the credit, and so does a wait, with one order left", () => {
  assert.deepEqual(count("credit", "none"), { all: 6, bad: 4 });
  assert.deepEqual(count("credit", "lock"), { all: 2, bad: 0 });
  assert.deepEqual(count("credit", "wait"), { all: 1, bad: 0 });
});

test("the tools block the right side and never leave both stuck", () => {
  assert.equal(allowed("export", "lock", [0], 1), false);
  assert.equal(allowed("export", "wait", [1], 1), false);
  assert.equal(allowed("export", "wait", [0, 0, 1], 1), true);
  assert.equal(allowed("credit", "wait", [], 1), false);
  for (const b of BUGS) for (const t of TOOLS) for (const o of orders(b, t)) for (let i = 0; i < 4; i++) {
    assert.ok(allowed(b, t, o.slice(0, i), 0) || allowed(b, t, o.slice(0, i), 1));
  }
});

test("a blocked step changes nothing", () => {
  const s = play(init(), { type: "tool", tool: "lock" });
  const t = go(s, 0, 1);
  assert.deepEqual(t.done, [0]);
});

test("solved when each bug was tried with its tool, reset clears it", () => {
  const s = play(init(), { type: "tool", tool: RIGHT.export }, { type: "all" }, { type: "bug", bug: "credit" }, { type: "tool", tool: RIGHT.credit }, { type: "all" });
  assert.equal(solved(s), true);
  assert.equal(solved(play(s, { type: "again" })), true);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
