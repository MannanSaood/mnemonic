import { test } from "node:test";
import assert from "node:assert/strict";
import { START, answer, byProduct, facts, init, realFee, split, step, total, type Action, type State } from "../src/playgrounds/data-engineering-grain-and-star-schema/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("grain: the join says 47, DISTINCT says 17, the customers paid 22", () => {
  assert.equal(realFee(START), 2200);
  assert.equal(total(facts(START, "wide")), 4700);
  assert.equal(total(facts(START, "distinct")), 1700);
  assert.equal(total(facts(START, "own")), 2200);
  assert.equal(total(facts(START, "share")), 2200);
});
test("grain: a new line changes the joined total and no other right one", () => {
  const s = run(init(), { type: "design", value: "wide" }, { type: "add", order: "O3" });
  assert.equal(answer(s).cents, 5500);
  assert.equal(answer({ ...s, design: "share" }).cents, 2200);
  assert.equal(answer({ ...s, design: "own" }).cents, 2200);
});
test("grain: per product only the split adds up, and the order table cannot answer", () => {
  const s = run(init(), { type: "question", value: "product" }, { type: "design", value: "own" });
  assert.equal(answer(s).cents, null);
  assert.equal(answer({ ...s, design: "share" }).right, true);
  assert.equal(answer({ ...s, design: "wide" }).right, false);
  assert.equal(answer({ ...s, design: "distinct" }).right, false);
  assert.equal(byProduct(START, "share")!.length, 4);
});
test("grain: parts always add up to the fee, and lines are limited", () => {
  for (const fee of [1, 500, 799, 1001]) for (const o of START) assert.equal(split(fee, o.lines).reduce((a, b) => a + b, 0), fee);
  let s = init();
  for (let i = 0; i < 9; i++) s = step(s, { type: "add", order: "O2" });
  assert.equal(s.orders[1].lines.length, 5);
  assert.equal(s.added, 4);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
