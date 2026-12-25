import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, DESIGNS, NEW, OLD, ORDERS, fee, init, left, mixedOrders, outcome, play, step, type Action, type State, type Who } from "../src/playgrounds/go-internals-atomics/model.ts";

const T = "go-internals-atomics: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const go = (order: string): Action[] => order.split("").map((who) => ({ type: "run", who: who as Who }));

test(T + "the fees match the Go program for a 10.00 payment", () => {
  // go1.25.1, updater and reader in a loop: two atomics gave 29, 34, 59 and 64. The pointer gave 34 and 59.
  const seen = (d: (typeof DESIGNS)[number]) => [...new Set(ORDERS.map((o) => outcome(d, o, 1000)!.cents))].sort((a, b) => a - b);
  assert.deepEqual(seen("fields"), [29, 34, 59, 64]);
  assert.deepEqual(seen("twice"), [29, 34, 59], "64 needs a plan change in the other direction");
  assert.deepEqual(seen("pointer"), [34, 59]);
  assert.deepEqual([fee(1000, OLD), fee(1000, NEW)], [59, 34]);
});

test(T + "two atomic fields allow a fee that nobody set", () => {
  const s = run(init(), { type: "guess", guess: "whole" }, ...go("wrr"));
  const o = outcome(s.design, s.order, s.amount)!;
  assert.equal(o.kind, ANSWER);
  assert.equal(o.cents, 166);
  assert.equal(outcome("fields", ["r", "w", "w", "r"], 4000)!.cents, 116);
  assert.equal(run(s, { type: "guess", guess: "mixed" }).guess, "whole", "no second guess after the answer");
});

test(T + "how many of the six orders mix two plans", () => {
  assert.equal(ORDERS.length, 6);
  assert.deepEqual(Object.fromEntries(DESIGNS.map((d) => [d, mixedOrders(d)])), { fields: 2, reversed: 4, pointer: 0, twice: 2, inplace: 2 });
});

test(T + "a payment that holds the pointer keeps the old plan to the end", () => {
  const m = play("pointer", ["r", "w", "w", "r"]);
  assert.deepEqual([m.held, m.now], [OLD, NEW]);
  assert.equal(outcome("pointer", ["r", "w", "w", "r"], 4000)!.kind, "old");
  assert.equal(outcome("twice", ["r", "w", "w", "r"], 4000)!.kind, "mixed");
});

test(T + "a plan that is built but not stored is seen by nobody", () => {
  const m = play("pointer", ["w"]);
  assert.deepEqual([m.now, m.built], [OLD, NEW]);
  assert.equal(outcome("pointer", ["w", "r", "r"], 4000)!.kind, "old");
});

test(T + "changing the shared plan in place reaches the payment that holds it", () => {
  const m = play("inplace", ["r", "w", "w", "r"]);
  assert.deepEqual([m.rate, m.fixed], [290, 0]);
});

test(T + "each side has two lines, and changing the design starts over", () => {
  let s = run(init(), ...go("www"));
  assert.equal(s.order.length, 2);
  assert.equal(left(s, "w"), 0);
  s = run(s, { type: "all" }, { type: "all" }, { type: "design", design: "pointer" });
  assert.deepEqual([s.order, s.tried], [[], ["fields"]]);
  assert.deepEqual(run(s, { type: "reset" }), init());
  assert.deepEqual(OLD, { rate: 290, fixed: 30 }, "the starting plan is never changed");
});
