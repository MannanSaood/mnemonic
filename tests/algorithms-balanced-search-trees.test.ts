import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX, ORDERS, SOME, atScale, inOrder, init, insert, levels, lift, limit, path, step, summary, total,
  type Action, type State, type Tree,
} from "../src/playgrounds/algorithms-balanced-search-trees/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const lifts = (...ks: number[]): Action[] => ks.map((k) => ({ type: "lift", k }));
const oneTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

test("search trees: sorted keys make a chain, and four lifts make it flat", () => {
  let s = run(init(), { type: "predict", value: "same" }, { type: "fill", to: SOME });
  assert.equal(levels(s.tree), 7);
  assert.match(step(s, { type: "find" }).note, /after 7 comparisons/);
  assert.equal(s.revealed, false);
  s = run(s, ...lifts(2, 4, 6, 4));
  assert.equal(levels(s.tree), 3);
  assert.deepEqual(inOrder(s.tree), oneTo(7));
  assert.ok(s.revealed);
  assert.match(step(s, { type: "find" }).note, /after 3 comparisons: 4, 6, 7/);
  assert.match(summary(s), /Your 4 rotations took the tree from 7 levels to 3, .* No tree with this many keys has fewer/);
});

test("search trees: lifting the old parent undoes a rotation", () => {
  const s = run(init(), { type: "fill", to: 7 }, ...lifts(5));
  assert.match(s.note, /5 went above 4.*Press 4 to undo/);
  assert.deepEqual(step(s, { type: "lift", k: 4 }).tree, run(init(), { type: "fill", to: 7 }).tree);
});

test("search trees: repair on every insert keeps 15 sorted keys at 4 levels with 11 rotations", () => {
  const plain = run(init(), { type: "fill", to: MAX });
  assert.equal(levels(plain.tree), 15);
  const s = step(plain, { type: "auto", on: true });
  assert.equal(levels(s.tree), 4);
  assert.equal(s.turns, 11);
  assert.equal(s.most, 1);
  assert.match(summary(s), /Repair took 11 rotations, at most 1 for one insert\. Without it, the same keys make 15 levels/);
  assert.equal(step(s, { type: "lift", k: 1 }), s);
});

test("search trees: a mixed order gives a usable tree without repair", () => {
  const s = run(init(), { type: "order", order: "mixed" }, { type: "fill", to: MAX });
  assert.deepEqual([...ORDERS.mixed].sort((a, b) => a - b), oneTo(MAX));
  assert.equal(levels(s.tree), 6);
  const auto = step(s, { type: "auto", on: true });
  assert.equal(levels(auto.tree), 4);
  assert.ok(auto.turns > 0 && auto.most <= 2);
  assert.match(summary(auto), /never lets 15 keys go beyond 5 levels/);
  assert.deepEqual([1, 2, 4, 7, 12, 20, 1_051_200, 100_000].map(limit), [1, 2, 3, 4, 5, 6, 28, 23]);
});

test("search trees: every rotation keeps the order, every AVL insert keeps siblings within one level", () => {
  let seed = 3;
  const rnd = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  const even = (t: Tree | null): boolean => !t || (Math.abs(levels(t.l) - levels(t.r)) <= 1 && even(t.l) && even(t.r));
  let plain: Tree | null = null, auto: Tree | null = null;
  const keys = new Set<number>();
  for (let i = 0; i < 400; i++) {
    const k = rnd(1000), lifted: number[] = [];
    keys.add(k);
    plain = insert(plain, k);
    auto = insert(auto, k, lifted);
    plain = lift(plain, [...keys][rnd(keys.size)]);
    const want = [...keys].sort((a, b) => a - b);
    assert.deepEqual(inOrder(plain), want);
    assert.deepEqual(inOrder(auto), want);
    assert.ok(even(auto) && lifted.length <= 2);
    assert.equal(path(plain, k).at(-1), k);
  }
});

test("search trees: 1,000 keys", () => {
  const a = atScale(1000);
  assert.equal(a.chain, 500.5);
  assert.ok(a.auto < 9.1 && a.mixed > a.auto && a.mixed < 16);
  assert.equal(total(insert(insert(null, 1), 2)), 3);
});

test("search trees: guards, prediction lock, restart and reset", () => {
  const a = init();
  assert.equal(step(a, { type: "lift", k: 1 }), a);
  assert.equal(step(a, { type: "find" }), a);
  assert.equal(summary(a), "");
  let s = run(a, { type: "predict", value: "swap" }, { type: "fill", to: 3 }, ...lifts(1));
  assert.equal(s.turns, 0);
  assert.match(s.note, /root already/);
  s = run(s, ...lifts(2), { type: "predict", value: "same" });
  assert.equal(s.prediction, "swap");
  assert.equal(step(s, { type: "restart" }).count, 0);
  assert.equal(run(a, { type: "auto", on: true }, { type: "fill", to: 99 }).count, MAX);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
