import { test } from "node:test";
import assert from "node:assert/strict";
import { MONTHS, NOTHING, first, init, run, step, total } from "../src/playgrounds/machine-learning-drift-and-retraining/model.ts";

test("drift: rising prices ring at the inputs first, two months before the answers", () => {
  assert.deepEqual([first("prices", "inputs"), first("prices", "outputs"), first("prices", "answers")], [6, 6, 8]);
});
test("drift: changed habits are seen by the answers only", () => {
  assert.deepEqual([first("habits", "inputs"), first("habits", "outputs"), first("habits", "answers")], [null, null, 8]);
});
test("drift: retraining on the right alarm saves money, on the wrong one nothing", () => {
  assert.equal(total(run("habits", NOTHING)), 7777);
  assert.equal(total(run("habits", { ...NOTHING, inputs: true })), 7777);
  assert.equal(total(run("habits", { ...NOTHING, answers: true })), 1929);
  assert.equal(total(run("prices", NOTHING)), 6690);
  assert.equal(total(run("prices", { ...NOTHING, inputs: true })), 895);
  assert.equal(total(run("prices", { ...NOTHING, answers: true })), 1055);
});
test("drift: after retraining on answers the model fits again", () => {
  const last = run("habits", { ...NOTHING, answers: true })[MONTHS - 1];
  assert.ok(Math.abs(last.said - last.late) < 0.02);
});
test("drift: the prediction opens when the first answers are in", () => {
  let s = step(init(), { type: "next", by: 2 });
  assert.equal(s.revealed, false);
  s = step(s, { type: "next", by: 1 });
  assert.equal(s.revealed, true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
