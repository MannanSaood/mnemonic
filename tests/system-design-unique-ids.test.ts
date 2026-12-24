import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MACHINES, PER_MS, SCHEMES, duplicates, init, misplaced, scramble, step, waited,
  type Action, type Machine, type State,
} from "../src/playgrounds/system-design-unique-ids/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const order = (machine: Machine): Action => ({ type: "order", machine });
const dup = (s: State, k: (typeof SCHEMES)[number]) => duplicates(s.orders, k).size;
const mis = (s: State, k: (typeof SCHEMES)[number]) => misplaced(s.orders, k).size;

test("unique ids: at the start only the per-machine counters repeat, and random has no order", () => {
  const s = init();
  assert.equal(dup(s, "local"), 2, "A, B and C all hand out 1");
  for (const k of ["shared", "random", "time"] as const) assert.equal(dup(s, k), 0);
  assert.equal(mis(s, "shared"), 0);
  assert.equal(mis(s, "time"), 0);
  assert.ok(mis(s, "random") > 0);
});

test("unique ids: a clock set back 4 ms makes the time scheme repeat an ID (the predict answer)", () => {
  // A numbered an order at 100. Now is 104, and A's clock reads 100 again after the correction.
  const s = run(init(), { type: "clock", machine: "A", by: -4 }, order("A"));
  assert.equal(dup(s, "time"), 1);
  assert.equal(s.orders[4].ids.time, s.orders[0].ids.time);
  assert.ok(s.sawBack);
  assert.equal(dup(s, "random"), 0);
  assert.equal(dup(s, "shared"), 0);
});

test("unique ids: with the guard on, the same machine waits and repeats nothing", () => {
  const s = run(init(), { type: "guard" }, { type: "clock", machine: "A", by: -3 }, order("A"), order("A"), order("A"));
  assert.equal(dup(s, "time"), 0);
  assert.equal(waited(s.orders), 2);
  assert.equal(mis(s, "time"), 0);
});

test("unique ids: a slow clock on another machine only spoils the order, and the guard cannot see it", () => {
  const s = run(init(), { type: "guard" }, { type: "clock", machine: "B", by: -3 }, order("A"), order("C"), order("B"));
  assert.equal(dup(s, "time"), 0);
  assert.ok(misplaced(s.orders, "time").has(s.orders.length));
  assert.equal(waited(s.orders), 0);
});

test("unique ids: two machines with one number collide in the same millisecond", () => {
  assert.equal(dup(run(init(), { type: "all" }), "time"), 0);
  const s = run(init(), { type: "sameNumber" }, { type: "all" });
  assert.equal(dup(s, "time"), 1);
  assert.equal(dup(run(init(), { type: "guard" }, { type: "sameNumber" }, { type: "all" }), "time"), 1, "the guard does not help");
});

test("unique ids: a burst past the sequence waits for the next millisecond", () => {
  const s = run(init(), { type: "burst", machine: "C" });
  assert.equal(dup(s, "time"), 0);
  assert.equal(waited(s.orders), 1);
  assert.deepEqual(s.orders.slice(-6).map((o) => o.parts.s), [0, 1, 2, 3, 0, 1]);
  assert.equal(PER_MS, 4);
});

test("unique ids: scramble never repeats for the sizes used; reset restores", () => {
  assert.equal(new Set(Array.from({ length: 5000 }, (_, i) => scramble(i + 1))).size, 5000);
  assert.equal(MACHINES.length, 3);
  assert.deepEqual(run(init(), { type: "all" }, { type: "reset" }), init());
});
