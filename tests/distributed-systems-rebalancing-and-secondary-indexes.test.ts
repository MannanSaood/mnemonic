import { test } from "node:test";
import assert from "node:assert/strict";
import { ORDERS, breakEven, init, nodeOfPart, partCount, percent, planAdd, sizes, step, touch, visits, type Action, type State } from "../src/playgrounds/distributed-systems-rebalancing-and-secondary-indexes/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const add: Action = { type: "add" };
const fixed: Action = { type: "place", place: "fixed" };
const global: Action = { type: "index", index: "global" };
const act = (op: "search" | "save" | "email"): Action => ({ type: "do", op });

test("rebalancing: hash % nodes moves about three quarters from 3 to 4 nodes, mostly between old ones", () => {
  const s = run(init(), add);
  const p = percent(s.moved!.orders);
  assert.ok(p >= 70 && p <= 80, `${p}%`);
  assert.ok(s.moved!.toNew < s.moved!.orders / 2);
  assert.ok(s.done.includes("most"));
});

test("rebalancing: fixed partitions move whole and only to the new node", () => {
  const before = run(init(), fixed), s = step(before, add);
  assert.equal(s.moved!.parts.length, 3);
  const p = percent(s.moved!.orders);
  assert.ok(p >= 20 && p <= 30, `${p}%`);
  for (let i = 0; i < 12; i++) {
    if (nodeOfPart(before, i) !== nodeOfPart(s, i)) assert.equal(nodeOfPart(s, i), 3);
  }
  assert.deepEqual(sizes(before), sizes(s), "no order changes its partition");
  assert.equal(sizes(s).reduce((a, b) => a + b), ORDERS);
});

test("rebalancing: with 6 partitions the seventh node gets nothing", () => {
  const s = run(init(), { type: "parts", parts: 6 }, add, add, add);
  assert.equal(s.nodes, 6);
  assert.ok(!s.done.includes("empty"));
  const t = step(s, add);
  assert.deepEqual(t.moved!.parts, []);
  assert.ok(t.done.includes("empty"));
  assert.equal(run(t, add, add, add).nodes, 8);
});

test("rebalancing: shares stay within one partition of each other", () => {
  for (const parts of [6, 12, 24]) {
    let a = Array.from({ length: parts }, (_, p) => p % 3);
    for (let node = 3; node < 8; node++) {
      const took = planAdd(a, node);
      a = a.map((n, p) => (took.includes(p) ? node : n));
      const c = Array.from({ length: node + 1 }, (_, n) => a.filter((x) => x === n).length);
      assert.ok(Math.max(...c) - Math.min(...c) <= 1, `${parts} on ${node + 1}: ${c}`);
    }
  }
});

test("indexes: a local search asks every partition, writes stay in one", () => {
  const s = run(init(), fixed);
  assert.equal(touch(s, "search", 0).total, 12);
  for (let t = 0; t < 50; t++) { assert.equal(touch(s, "save", t).total, 1); assert.equal(touch(s, "email", t).total, 1); }
  assert.ok(run(s, act("search")).done.includes("wide"));
  assert.equal(touch(run(s, { type: "parts", parts: 24 }), "search", 0).total, 24);
});

test("indexes: a global search asks few partitions, writes touch several", () => {
  const s = run(init(), fixed, global);
  let three = 0;
  for (let t = 0; t < 100; t++) {
    const f = touch(s, "search", t);
    assert.ok(f.total <= 4 && f.entries.length === 1);
    assert.ok(touch(s, "save", t).total <= 2);
    const e = touch(s, "email", t).total;
    assert.ok(e >= 1 && e <= 3);
    if (e === 3) three++;
  }
  assert.ok(three > 50);
  assert.ok(run(s, act("email"), act("email"), act("email")).done.includes("three"));
});

test("indexes: the break-even point matches the visits", () => {
  const s = run(init(), fixed);
  assert.equal(breakEven(s), 12.5);
  const at = (n: number) => visits(run(s, { type: "searches", n }));
  assert.ok(at(10).local < at(10).global);
  assert.ok(at(15).local > at(15).global);
  assert.equal(breakEven(init()), null);
  assert.equal(partCount(init()), 3);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
