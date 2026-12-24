import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BIG, LIMIT, MAX_NODES, RATE, SHOWN, init, nodeOf, nodesFor, owner, position, step, writeRates,
  type Action, type Key, type State,
} from "../src/playgrounds/distributed-systems-partitioning-and-consistent-hashing/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const key = (k: Key): Action => ({ type: "key", key: k });
const writes: Action = { type: "ask", q: "writes" }, split: Action = { type: "split" }, big: Action = { type: "big" };
const top = (s: State) => Math.max(...writeRates(s));

test("partitioning: by time, one node takes every write (the predict answer)", () => {
  const s = run(init(), writes);
  assert.deepEqual(writeRates(s), [0, 0, 0, RATE]);
  assert.equal(s.seen["time:writes"]!.nodes, 1);
  assert.ok(!s.done.includes("calm"));
});

test("partitioning: each key gives its own set of cheap questions", () => {
  const cost = (k: Key) => (["writes", "account", "day"] as const).map((q) => {
    const s = run(init(), key(k), { type: "ask", q });
    return q === "writes" ? top(s) <= LIMIT : s.seen[`${k}:${q}`]!.nodes === 1;
  });
  assert.deepEqual(cost("time"), [false, false, true]);
  assert.deepEqual(cost("event"), [true, false, false]);
  assert.deepEqual(cost("account"), [true, true, false]);
});

test("partitioning: splitting the time range never cools the last node", () => {
  let s = init();
  while (s.parts.length < MAX_NODES) {
    s = step(s, split);
    assert.equal(top(s), RATE);
  }
  assert.ok(s.done.includes("split"));
  assert.equal(step(s, split), s, "no more nodes");
});

test("partitioning: half of the traffic in one account defeats the account key, even after splits", () => {
  let s = run(init(), big, key("account"), writes);
  assert.ok(top(s) > LIMIT);
  assert.ok(s.done.includes("whale"));
  while (s.parts.length < MAX_NODES) s = step(s, split);
  assert.ok(top(s) >= RATE / 2, "one account cannot be cut");
  assert.ok(top(run(init(), big, key("event"))) <= LIMIT, "unique event IDs still spread");
});

test("partitioning: the drawn rows agree with the nodes a question is sent to", () => {
  for (const k of ["time", "event", "account"] as Key[]) {
    for (const s of [run(init(), key(k)), run(init(), key(k), split, split)]) {
      for (const account of SHOWN) for (let day = 0; day < 8; day++) for (let i = 0; i < 4; i++) {
        const n = nodeOf(s, account, day, i);
        assert.ok(nodesFor(s, "account", { account, day }).includes(n));
        assert.ok(nodesFor(s, "day", { account, day }).includes(n));
      }
    }
  }
});

test("partitioning: rates add up, ranges cover the line, and reset clears everything", () => {
  for (const k of ["time", "event", "account"] as Key[]) for (const b of [false, true]) {
    const s = run(init(), ...(b ? [big] : []), key(k), split, split);
    assert.ok(Math.abs(writeRates(s).reduce((x, y) => x + y, 0) - RATE) < 5);
    for (let i = 0; i < 100; i++) assert.ok(owner(s.parts, i / 100) >= 0);
  }
  assert.equal(position("account", BIG, 1, "x"), position("account", BIG, 7, "y"));
  const s = run(init(), writes, big);
  assert.deepEqual(s.seen, {}, "old numbers do not apply to the new traffic");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
