import { test } from "node:test";
import assert from "node:assert/strict";
import { everyOrder, init, step, type Action, type State } from "../src/playgrounds/rust-building-primitives/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());
const s = (who: number): Action => ({ type: "step", who });

test("last owner: subtract, then look gives the buffer back twice", () => {
  const st = run({ type: "predict", value: "once" }, s(0), s(1), s(0), s(1));
  assert.equal(st.run.freed, 2);
  assert.equal(st.revealed, true);
  assert.deepEqual(everyOrder("subLook", 2), { orders: 6, never: 0, once: 2, more: 4 });
});

test("last owner: look, then subtract forgets the buffer", () => {
  assert.equal(run({ type: "way", value: "lookSub" }, s(0), s(1), s(0), s(1)).run.freed, 0);
  const all = everyOrder("lookSub", 2);
  assert.equal(all.never, 4);
  assert.equal(all.more, 0);
});

test("last owner: the subtraction's own answer is right in every order", () => {
  for (const n of [2, 3]) {
    const all = everyOrder("answer", n);
    assert.equal(all.once, all.orders);
    assert.equal(all.orders, n === 2 ? 2 : 6);
  }
});

test("last owner: with three threads it gets worse", () => {
  const all = everyOrder("subLook", 3);
  assert.equal(all.orders, 90);
  assert.ok(all.more / all.orders > 4 / 6);
  assert.equal(run({ type: "every" }, { type: "every" }).tried.length, 1);
});
