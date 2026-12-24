import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ORDERS, PER_LINE, VALUES, compare, init, sequence, solved, step, time,
  type Action, type Machine, type Order, type State,
} from "../src/playgrounds/computer-architecture-memory-hierarchy-and-locality/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const ram = (machine: Machine, order: Order) =>
  play(init(), { type: "machine", value: machine }, { type: "order", value: order }, { type: "run" }).counts.RAM;

test("line size: every order reads every value exactly once", () => {
  for (const o of ORDERS) {
    const seq = sequence(o);
    assert.equal(seq.length, VALUES);
    assert.equal(new Set(seq).size, VALUES);
  }
});

test("line size: machine A doubles its RAM trips up to step 8, then goes flat", () => {
  assert.deepEqual((["1", "2", "4", "8", "16"] as Order[]).map((o) => ram("A", o)), [32, 64, 128, 256, 256]);
});

test("line size: machine B is still climbing at step 16, because its lines are twice as long", () => {
  assert.deepEqual((["1", "2", "4", "8", "16"] as Order[]).map((o) => ram("B", o)), [16, 32, 64, 128, 256]);
});

test("line size: a shuffled index misses several times more than table order", () => {
  assert.equal(ram("A", "shuffled"), 209);
  assert.equal(ram("A", "1"), 32);
});

test("line size: one cold read brings a whole line, and its neighbours then hit L1", () => {
  let s = step(init(), { type: "step", n: 1 });
  assert.equal(s.last?.level, "RAM");
  s = step(s, { type: "step", n: 7 });
  assert.deepEqual(s.counts, { L1: 7, L2: 0, RAM: 1 });
  s = step(s, { type: "step", n: 1 });
  assert.equal(s.counts.RAM, 2);
});

test("line size: naming the line size is checked per machine", () => {
  let s = step(init(), { type: "guess", value: 8 });
  assert.ok(solved(s));
  s = play(s, { type: "machine", value: "B" }, { type: "guess", value: 8 });
  assert.ok(!solved(s));
  s = step(s, { type: "guess", value: 16 });
  assert.ok(solved(s) && PER_LINE.B === 16);
});

test("line size: the result compares the reader's best and worst runs", () => {
  const s = play(init(), { type: "run" }, { type: "order", value: "8" }, { type: "run" });
  const c = compare(s)!;
  assert.equal(c.best, "1");
  assert.equal(c.worst, "8");
  assert.equal(time(c.a), 32 * 100 + 224);
  assert.equal(time(c.b), 25600);
  assert.equal(compare(step(init(), { type: "run" })), null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
