import { test } from "node:test";
import assert from "node:assert/strict";
import { BANK, MORNINGS, MORNING_IDS, init, minutes, rowsAt, step, summary, total, type Action, type Stage, type State } from "../src/playgrounds/data-engineering-the-data-lifecycle/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (m: (typeof MORNING_IDS)[number]) => [0, 1, 2, 3, 4].map((i) => total(rowsAt(m, i as Stage)));

test("data-lifecycle: every morning the report is wrong, in three ways", () => {
  assert.deepEqual(at("meaning"), [300, 300, 300, 300, 300]);
  assert.deepEqual(at("copy"), [210, 160, 160, 160, 160]);
  assert.deepEqual(at("join"), [210, 210, 210, 270, 270]);
  for (const m of MORNING_IDS) assert.notEqual(at(m)[4], BANK);
});
test("data-lifecycle: on two mornings the totals change exactly at the fault", () => {
  for (const m of ["copy", "join"] as const) { const t = at(m), f = MORNINGS[m].fault; assert.notEqual(t[f], t[f + 1]); }
  assert.ok(rowsAt("meaning", 0).some((r) => r.note === "pay in 30 days"));
});
test("data-lifecycle: looks cost once, a wrong answer costs an hour, the right one ends it", () => {
  let s = run(init(), { type: "look", stage: 2 }, { type: "look", stage: 2 }, { type: "blame", handover: 3 }, { type: "blame", handover: 3 });
  assert.equal(minutes(s), 70);
  s = run(s, { type: "look", stage: 0 }, { type: "blame", handover: 0 });
  assert.equal(s.found, true);
  assert.deepEqual(s.solved.meaning, { looks: 2, minutes: 100, misses: 1 });
  assert.match(summary(s)!, /1 of 3 .*2 looks and 100 minutes.*: 0\./);
  s = run(s, { type: "morning", value: "copy" });
  assert.equal(minutes(s), 0);
  assert.ok(s.solved.meaning);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
