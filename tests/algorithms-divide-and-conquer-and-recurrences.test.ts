import { test } from "node:test";
import assert from "node:assert/strict";
import { ARRIVALS, MAX_SPLITS, PAIRS, count, init, mergeLimit, run, step, summary, type Action, type Order, type State } from "../src/playgrounds/algorithms-divide-and-conquer-and-recurrences/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const split: Action = { type: "split", by: 1 };
const orders = Object.keys(ARRIVALS) as Order[];

test("divide and conquer: splitting alone never saves a comparison", () => {
  for (const o of orders) for (let d = 0; d <= MAX_SPLITS; d++) assert.equal(count(ARRIVALS[o], d, "all").comparisons, PAIRS);
  const s = play(init(), { type: "predict", value: "same" }, split);
  assert.ok(s.revealed);
  const one = run(s);
  assert.equal(one.rest, 56);
  assert.equal(one.levels[0].comparisons, 64);
  assert.deepEqual(run(play(s, split, split, split)).levels.map((l) => l.comparisons), [64, 32, 16, 8]);
  assert.match(summary(s), /split once and still made 120/);
});

test("divide and conquer: sorted halves give the same answer with far fewer comparisons", () => {
  for (const o of orders) {
    const a = ARRIVALS[o], wrong = count(a, 0, "all").wrong;
    for (let d = 0; d <= MAX_SPLITS; d++) for (const j of ["all", "sorted"] as const) assert.equal(count(a, d, j).wrong, wrong, `${o} ${d} ${j}`);
    const full = count(a, MAX_SPLITS, "sorted");
    assert.ok(full.comparisons <= mergeLimit(16));
    full.levels.forEach((l) => assert.ok(l.comparisons <= 16 - l.joins));
  }
  const at = (o: Order, d: number) => count(ARRIVALS[o], d, "sorted").comparisons;
  assert.deepEqual([0, 1, 2, 3, 4].map((d) => at("mixed", d)), [120, 70, 52, 47, 47]);
  assert.equal(at("near", 4), 34);
  assert.equal(at("reversed", 4), 32);
  assert.deepEqual(count(ARRIVALS.mixed, 4, "sorted").levels.map((l) => l.comparisons), [14, 14, 11, 8]);
  assert.deepEqual(orders.map((o) => count(ARRIVALS[o], 0, "all").wrong), [3, 40, 120]);
  const s = play(init(), split, { type: "join", join: "sorted" }, split, split, split);
  assert.match(summary(s), /split 4 times and found the same 40 wrong pairs with 47 comparisons in place of 120/);
});

test("divide and conquer: the limits quoted in the lesson", () => {
  assert.equal(mergeLimit(16), 49);
  assert.equal(mergeLimit(1_000_000), 18_951_425);
});

test("divide and conquer: joining is locked until the first split", () => {
  assert.equal(step(init(), { type: "join", join: "sorted" }).join, "all");
  assert.equal(play(init(), split, { type: "join", join: "sorted" }).join, "sorted");
  assert.equal(play(init(), { type: "split", by: -1 }).splits, 0);
});
