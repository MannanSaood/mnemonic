import { test } from "node:test";
import assert from "node:assert/strict";
import { ALARM_COSTS, BAD, MISS_COSTS, PAYMENTS, cheapest, costAt, count, formula, init, step } from "../src/playgrounds/machine-learning-yes-or-no/model.ts";

test("line: with 100 to 1 the cheapest line is 1%, and 50% costs fifteen times as much", () => {
  assert.equal(cheapest(100, 1), 1);
  assert.equal(costAt(1, 100, 1), 1714);
  assert.equal(costAt(50, 100, 1), 25_798);
});
test("line: the formula is close to the counted optimum for all costs", () => {
  for (const m of MISS_COSTS) for (const a of ALARM_COSTS) {
    const near = costAt(Math.min(100, Math.max(1, Math.round(formula(m, a)))), m, a);
    assert.ok(near <= costAt(cheapest(m, a), m, a) * 1.1, `${m}/${a}`);
  }
});
test("line: the counts always cover all false payments, and the scores are honest", () => {
  for (const t of [0, 1, 50, 100]) assert.equal(count(t).caught + count(t).missed, BAD);
  const some = PAYMENTS.filter((x) => x.p > 0.15 && x.p < 0.35), share = some.filter((x) => x.bad).length / some.length;
  assert.ok(Math.abs(share - 0.25) < 0.05);
});
test("line: the button moves the line to the cheapest place", () => {
  const s = step(step(init(), { type: "alarm", value: 20 }), { type: "show" });
  assert.equal(s.line, 18);
  assert.equal(step(s, { type: "guess", value: "50" }).guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
