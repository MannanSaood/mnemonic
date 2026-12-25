import { test } from "node:test";
import assert from "node:assert/strict";
import { K, N, TIMES, atScale, compared, counting, init, sortComparisons, step, summary, type Action, type State, type Target } from "../src/playgrounds/algorithms-linear-time-sorting-and-selection/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const pick = (s: State, v: number): State => step(s, { type: "pick", index: s.row.indexOf(v) });
const sorted = [...TIMES].sort((a, b) => a - b);

test("selection: one split around 35 drops 7 values, and the median follows in 3 splits", () => {
  let s = pick(init(), 35);
  assert.equal(s.hi - s.lo, 8);
  assert.equal(s.splits[0].out, 7);
  assert.equal(s.row[8], 35);
  assert.ok(s.revealed && !s.found);
  s = pick(pick(s, 23), 31);
  assert.ok(s.found);
  assert.equal(compared(s), 14 + 7 + 1);
  assert.match(summary(s), /the median, 31 ms, with 3 splits and 22 comparisons\. Sorting all 15 takes \d+\. Your first pivot, 35 ms, put 7 values out/);
});

test("selection: always taking the fastest is worse than a sort", () => {
  const s = run(init(), { type: "rest", how: "fastest" });
  assert.equal(compared(s), 84);
  assert.ok(compared(s) > sortComparisons());
  assert.match(summary(s), /worse than a sort/);
});

test("selection: the 13th value comes with the three slowest on the right", () => {
  const s = run(init(), { type: "target", value: "top" }, { type: "rest", how: "random" });
  assert.equal(s.row[K.top], 52);
  assert.deepEqual(s.row.slice(12).sort((a, b) => a - b), [52, 55, 60]);
  assert.match(s.note, /three slowest/);
});

test("selection: any pivots find the right value, and random ones beat the sort on average", () => {
  let s = init(), total = 0;
  for (let i = 0; i < 500; i++) {
    for (const target of ["median", "top"] as Target[]) {
      s = run(s, { type: "target", value: target }, { type: "again" }, { type: "rest", how: "random" });
      assert.equal(s.row[K[target]], sorted[K[target]]);
      assert.deepEqual([...s.row].sort((a, b) => a - b), sorted);
      if (target === "median") total += compared(s);
    }
  }
  assert.ok(total / 500 < sortComparisons(), `${total / 500} against ${sortComparisons()}`);
});

test("selection: values that are out cannot be picked, and predictions lock", () => {
  let s = run(init(), { type: "predict", value: "all" });
  s = pick(s, 41);
  assert.equal(step(s, { type: "pick", index: N - 1 }), s);
  assert.equal(step(s, { type: "predict", value: "one" }).prediction, "all");
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test("counting: finds the same value, and the walk grows with the size of the values", () => {
  assert.deepEqual(counting("median", "ms"), { value: 31, added: 15, read: 32, counters: 61 });
  assert.deepEqual(counting("median", "us"), { value: 31, added: 15, read: 31001, counters: 60001 });
  assert.equal(counting("top", "ms").value, 52);
});

test("selection at 20 million: about 456 million, 68 million, 20 million", () => {
  const a = atScale("median", 20e6);
  assert.equal(Math.round(a.sort / 1e6), 456);
  assert.equal(Math.round(a.split / 1e6), 68);
  assert.equal(a.count, 20e6);
});
