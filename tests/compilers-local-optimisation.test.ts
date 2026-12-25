import { test } from "node:test";
import assert from "node:assert/strict";
import { OFFERS, block, byText, byValue, init, outcome, step, work, type Action, type State } from "../src/playgrounds/compilers-local-optimisation/model.ts";

const play = (...a: Action[]) => a.reduce<State>(step, init());
const right = (coupon: boolean, skip: number[]) => outcome(coupon, skip).orders.map((o) => o.ok);

test("local optimisation: equal text picks the one line that must not be skipped", () => {
  assert.deepEqual(byText(block(true)), [3]);
  assert.deepEqual(right(true, [3]), [true, false]);
  const wrong = outcome(true, [3]).orders[1];
  assert.equal(wrong.got.net, 3000);
  assert.equal(wrong.want.net, 2400);
  assert.equal(wrong.got.saved, 0);
});

test("local optimisation: value numbers find the other three, and all results stay right", () => {
  const v = byValue(block(true));
  assert.deepEqual(v.skip, [6, 7, 9]);
  assert.deepEqual(right(true, v.skip), [true, true]);
  assert.equal(work(block(true), []), 18);
  assert.equal(work(block(true), v.skip), 11);
  const n = (l: number) => v.rows.find((r) => r.line === l)!;
  assert.notEqual(n(1).dst, n(3).dst);
  assert.equal(n(3).dst, n(6).dst);
  assert.equal(n(8).dst, n(9).dst);
  assert.equal(n(7).dst, n(9).b);
});

test("local optimisation: value numbering picks the largest set that is right", () => {
  for (const coupon of [true, false]) {
    const sets = Array.from({ length: 16 }, (_, bits) => OFFERS.filter((_, i) => bits & (1 << i)));
    const safe = sets.filter((s) => right(coupon, s).every(Boolean));
    assert.equal(Math.min(...safe.map((s) => work(block(coupon), s))), work(block(coupon), byValue(block(coupon)).skip));
  }
});

test("local optimisation: without the coupon line the same text is the same value", () => {
  assert.deepEqual(byValue(block(false)).skip, [3, 6, 7, 9]);
  assert.deepEqual(right(false, [3, 6, 7, 9]), [true, true]);
});

test("local optimisation: guided scenarios reach their goals", () => {
  let s = play({ type: "toggle", line: 3 }, { type: "run" });
  assert.equal(s.goals.hidden, true);
  assert.equal(s.best, null);
  s = [{ type: "toggle", line: 3 }, { type: "toggle", line: 6 }, { type: "toggle", line: 7 }, { type: "toggle", line: 9 }, { type: "run" }].reduce((x, a) => step(x, a as Action), s);
  assert.equal(s.goals.best, true);
  assert.equal(s.best, 11);
  s = step(s, { type: "text" });
  assert.equal(s.goals.text, true);
  s = step(step(s, { type: "coupon" }), { type: "value" });
  assert.equal(s.goals.moved, true);
  assert.equal(s.ran!.work, 7);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
