import { test } from "node:test";
import assert from "node:assert/strict";
import { FAT, LEAN, STORIES, init, loadValues, passed, play, possible, solved, step, variables, type Action, type State } from "../src/playgrounds/react-minimal-state/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("react-minimal-state: with every copy stored, three of four stories contradict themselves", () => {
  const s = go(init(), { type: "predict", value: "total" }, { type: "all" });
  assert.equal(passed(s), 1);
  assert.deepEqual(STORIES.map((x) => play(x.id, FAT).faults.length), [0, 1, 3, 2]);
  assert.equal(go(s, { type: "predict", value: "all" }).predict, "total", "locked after the reveal");
});

test("react-minimal-state: the lean layout is right in all stories, with the same handlers", () => {
  let s = go(init(), { type: "choose", slot: "total", value: "derive" }, { type: "choose", slot: "count", value: "derive" });
  for (const x of STORIES) assert.ok(!play(x.id, s.layout).faults.some((f) => /total|header/.test(f)));
  s = go(s, { type: "choose", slot: "selected", value: "id" }, { type: "choose", slot: "load", value: "id" }, { type: "all" });
  assert.deepEqual(s.layout, LEAN);
  assert.ok(solved(s));
});

test("react-minimal-state: counts of variables and possible states", () => {
  assert.deepEqual([variables(FAT), possible(FAT)], [7, 64]);
  assert.deepEqual([variables(LEAN), possible(LEAN)], [3, 3]);
  assert.equal(loadValues(FAT).filter((v) => v.valid).length, 3);
});

test("react-minimal-state: facts cannot be worked out", () => {
  for (const x of STORIES) assert.ok(play(x.id, { ...LEAN, lines: "derive" }).faults.length > 0);
  assert.match(play("open", { ...LEAN, selected: "derive" }).faults[0], /customer's click/);
});
