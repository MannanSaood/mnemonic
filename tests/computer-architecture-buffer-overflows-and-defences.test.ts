import { test } from "node:test";
import assert from "node:assert/strict";
import { init, run, step, type Action, type Setup, type State } from "../src/playgrounds/computer-architecture-buffer-overflows-and-defences/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const set = (setup: Partial<Setup>): Action => ({ type: "set", setup });
const at = (s: Partial<Setup>) => run({ kind: "copy", length: 12, index: 34, bounds: false, guard: true, shadow: false, ...s });

test("overflow: a write that fits touches only the buffer", () => {
  assert.deepEqual([at({ length: 16 }).noticed, at({ length: 16 }).hit], ["nothing-wrong", []]);
});

test("overflow: a short one changes the amount and nobody notices", () => {
  assert.deepEqual(at({ length: 20 }), { touched: Array.from({ length: 20 }, (_, i) => i), hit: ["amount"], noticed: "never" });
});

test("overflow: the guard sees a copy that runs over it, at any length", () => {
  for (const length of [25, 33, 48]) assert.equal(at({ length }).noticed, "guard");
  assert.equal(at({ length: 40, guard: false }).noticed, "wrong-return");
});

test("overflow: an indexed write passes the guard, the shadow stack sees it", () => {
  assert.equal(at({ kind: "index" }).noticed, "wrong-return");
  assert.equal(at({ kind: "index", shadow: true }).noticed, "shadow");
  assert.equal(at({ kind: "index", index: 45, shadow: true }).noticed, "never");
});

test("overflow: the check before the write changes nothing", () => {
  const r = at({ length: 48, bounds: true });
  assert.deepEqual([r.touched, r.hit, r.noticed], [[], [], "before"]);
});

test("overflow: guided scenarios reach their goals", () => {
  const s = play(init(), set({ length: 20 }), { type: "run" }, set({ length: 30 }), { type: "run" }, set({ kind: "index" }), { type: "run" }, set({ shadow: true }), { type: "run" }, set({ bounds: true }), { type: "run" });
  assert.deepEqual(s.goals, { silent: true, guard: true, behind: true, shadow: true, bounds: true });
  assert.deepEqual([s.tried, s.damaged], [5, 4]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
