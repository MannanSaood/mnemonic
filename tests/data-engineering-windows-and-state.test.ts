import { test } from "node:test";
import assert from "node:assert/strict";
import { FOUND, fullOn, init, memory, step, type Action, type State } from "../src/playgrounds/data-engineering-windows-and-state/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const none = FOUND.length - 1, at = (label: string) => FOUND.findIndex((f) => f.label === label);

test("state: without a limit a year is 73 GB and the machine is full on day 81", () => {
  assert.equal(memory(1, none, 365), 73);
  assert.equal(fullOn(1, none), 81);
});
test("state: with a limit it is level after that time", () => {
  const week = at("7 days");
  assert.ok(Math.abs(memory(1, week, 7) - 1.4) < 1e-9);
  assert.equal(memory(1, week, 7), memory(1, week, 365));
  assert.ok(memory(1, week, 3) < memory(1, week, 7));
  assert.equal(fullOn(1, week), null);
});
test("state: a longer wait finds a little more for much more memory", () => {
  const ratio = memory(1, at("30 days"), 365) / memory(1, at("1 day"), 365);
  assert.equal(Math.round(ratio), 30);
  assert.equal(FOUND[at("30 days")].share - FOUND[at("1 day")].share, 19);
});
test("state: many clicks fill the machine even with a limit, and without one there is always a day", () => {
  assert.equal(fullOn(20, at("30 days")), 5);
  for (const c of [0.5, 5, 20]) assert.ok(fullOn(c, none)! > 0);
});
test("state: tried waits are listed in order, reset clears", () => {
  const s = run(init(), { type: "run" }, { type: "wait", value: 4 }, { type: "wait", value: 2 });
  assert.deepEqual(s.tried, [2, 4, none]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
