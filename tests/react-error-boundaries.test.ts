import { test } from "node:test";
import assert from "node:assert/strict";
import { init, revealed, standing, step, type Action, type State } from "../src/playgrounds/react-error-boundaries/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const crash: Action[] = [{ type: "typed", value: "250" }, { type: "data", value: false }, { type: "caught" }];

test("react-error-boundaries: a boundary around the page saves the message, not the work", () => {
  const s = go(init(), { type: "place", value: "app" }, ...crash);
  assert.deepEqual([standing(s.broken).length, s.lost, s.typed], [0, "250", ""]);
  assert.equal(go(s, { type: "send" }).sent, 0);
  assert.deepEqual(s.done, ["hide"]);
});

test("react-error-boundaries: a boundary around each widget keeps the rest", () => {
  const s = go(init(), { type: "place", value: "widgets" }, ...crash, { type: "send" });
  assert.deepEqual([standing(s.broken).length, s.typed, s.sent], [2, "250", 1]);
  assert.deepEqual(s.done, ["work"]);
  const again = go(s, { type: "retry" }, { type: "caught" });
  assert.equal(again.broken, "chart");
  assert.ok(!again.done.includes("back"));
});

test("react-error-boundaries: playing the challenges", () => {
  let s = go(init(), ...crash);
  assert.ok(revealed(s));
  s = go(s, { type: "place", value: "widgets" });
  assert.deepEqual([s.data, s.broken, s.typed], [true, null, ""]);
  s = go(s, ...crash, { type: "send" }, { type: "data", value: true }, { type: "retry" }, { type: "outside", where: "timer" });
  assert.equal(s.done.length, 4);
});
