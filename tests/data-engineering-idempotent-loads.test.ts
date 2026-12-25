import { test } from "node:test";
import assert from "node:assert/strict";
import { init, right, step, table, total, tuesday, type Action, type Design, type State } from "../src/playgrounds/data-engineering-idempotent-loads/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "run" };
const tue = (s: State, d: Design) => total(tuesday(table(s, d)));

test("idempotent: append counts the first half twice, the other two are right", () => {
  const one = run(init(), go), two = run(one, go);
  assert.deepEqual([tue(one, "append"), tue(one, "merge"), tue(one, "replace")], [125, 125, 0]);
  assert.deepEqual([tue(two, "append"), tue(two, "merge"), tue(two, "replace")], [355, 230, 230]);
});
test("idempotent: more runs change only the appended table, and Monday is never touched", () => {
  const four = run(init(), go, go, go, go, go);
  assert.equal(four.runs, 4);
  assert.deepEqual([tue(four, "append"), tue(four, "merge"), tue(four, "replace")], [815, 230, 230]);
  for (const d of ["append", "merge", "replace"] as const) assert.equal(total(table(four, d).filter((r) => r.day === "Mon")), 100);
});
test("idempotent: a cancelled order stays with merge and goes with replace", () => {
  const s = run(init(), { type: "cancelled", on: true }, { type: "stop", after: 4 }, go, go);
  assert.equal(tue(s, "merge"), 230);
  assert.equal(tue(s, "replace"), 195);
  assert.equal(right(s, "merge"), false);
  assert.equal(right(s, "replace"), true);
});
test("idempotent: a job that asks the clock loads another day", () => {
  const s = run(init(), { type: "clock", on: true }, go, go);
  for (const d of ["append", "merge", "replace"] as const) assert.equal(right(s, d), false);
  assert.ok(table(s, "replace").some((r) => r.day === "Wed"));
});
test("idempotent: every stopping point is harmless when the day is replaced, reset", () => {
  for (let n = 0; n <= 6; n++) assert.equal(right(run(init(), { type: "stop", after: n }, go, go), "replace"), true);
  assert.deepEqual(step(run(init(), go, go), { type: "reset" }), init());
});
