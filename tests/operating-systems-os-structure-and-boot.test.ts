import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_IN, ALL_OUT, ANSWER, GOAL_US, PART_IDS, crash, init, meetsGoal, messages, payCost, revealed, step, type Action, type State } from "../src/playgrounds/operating-systems-os-structure-and-boot/model.ts";

const T = "operating-systems-os-structure-and-boot: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "a driver inside the kernel takes the machine down", () => {
  const s = play(init(), { type: "guess", guess: "driver" }, { type: "crash" });
  assert.ok(revealed(s) && crash(s.layout).machine);
  assert.equal(ANSWER, "machine");
  assert.equal(step(s, { type: "guess", guess: "machine" }).guess, "driver");
});
test(T + "everything outside survives and costs 38 µs against 1.9", () => {
  assert.equal(payCost(ALL_IN), 1.9);
  assert.equal(payCost(ALL_OUT), 38);
  assert.equal(messages(ALL_OUT), 19);
  assert.deepEqual(crash(ALL_OUT).lost, ["reader"]);
});
test(T + "moving out only the drivers meets the goal", () => {
  const s = play(init(), { type: "move", part: "reader" }, { type: "move", part: "printer" }, { type: "crash" });
  assert.ok(meetsGoal(s.layout) && payCost(s.layout) < GOAL_US);
  assert.ok(!meetsGoal({ ...s.layout, files: false }) && !meetsGoal({ ...s.layout, net: false }));
});
test(T + "moving a part repairs the machine, and a second crash changes nothing", () => {
  const s = play(init(), { type: "crash" });
  assert.equal(step(s, { type: "crash" }), s);
  assert.equal(step(s, { type: "move", part: "net" }).crashed, false);
  assert.equal(PART_IDS.length, 4);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
