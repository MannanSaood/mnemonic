import { test } from "node:test";
import assert from "node:assert/strict";
import { ITEMS, REAL, flips, init, matrix, step, verdicts, wins } from "../src/playgrounds/ai-engineering-model-as-judge/model.ts";

test("judge: swapping the order flips more than half of the verdicts, not all", () => {
  assert.ok(flips(false) > 6 && flips(false) < 12, String(flips(false)));
  assert.ok(wins(verdicts("new", false)) - wins(verdicts("old", false)) === flips(false));
});

test("judge: padding wins points in either order", () => {
  assert.ok(wins(verdicts("old", true)) > wins(verdicts("old", false)));
  assert.ok(wins(verdicts("both", true)) > wins(verdicts("both", false)));
});

test("judge: verdicts that hold in both orders are right", () => {
  verdicts("both", false).forEach((v, i) => { if (v !== "tie") assert.equal(v, REAL[i] > 0 ? "new" : "old"); });
});

test("judge: agreement hides a judge that catches nothing", () => {
  assert.equal(ITEMS.length, 30);
  assert.deepEqual(matrix("always"), { agree: 24, caught: 0, bad: 6, falseAlarm: 0 });
  assert.deepEqual(matrix("score"), { agree: 22, caught: 1, bad: 6, falseAlarm: 3 });
  assert.deepEqual(matrix("rule"), { agree: 28, caught: 5, bad: 6, falseAlarm: 1 });
});

test("judge: the prediction locks after the swap", () => {
  const s = step(step(init(), { type: "order", order: "old" }), { type: "predict", value: "none" });
  assert.equal(s.prediction, null);
});
