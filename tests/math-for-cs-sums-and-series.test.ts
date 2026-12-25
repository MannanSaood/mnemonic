import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  BYTES, FACTORS, TOTALS, bill, fixed, growing, init, pack, pairs, step, worstShare, type Action, type State,
} from "../src/playgrounds/math-for-cs-sums-and-series/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (n: (typeof TOTALS)[number]): Action => ({ type: "total", value: TOTALS.indexOf(n) });

t("sums: the snapshot lists match a real run", () => {
  const seenF: number[] = [], seenG: number[] = [];
  let next = 10_000;
  for (let n = 1; n <= 200_000; n++) {
    if (n % 10_000 === 0) seenF.push(n);
    if (n >= next) { seenG.push(n); next = n * 2; }
  }
  assert.deepEqual(fixed(200_000, 10_000), seenF);
  assert.deepEqual(growing(200_000, 2), seenG);
});

t("sums: the numbers the lesson quotes", () => {
  const small = bill(fixed(200_000, 10_000)), large = bill(fixed(10_000_000, 10_000)), wide = bill(fixed(10_000_000, 100_000));
  assert.deepEqual([small.snapshots, small.total, small.inLast], [20, 2_100_000, 10.5]);
  assert.deepEqual([large.snapshots, large.total, large.inLast], [1_000, 5_005_000_000, 500.5]);
  assert.equal(large.total * BYTES, 500.5e9);
  assert.equal(wide.total, 505_000_000);
  const dbl = bill(growing(10_000_000, 2));
  assert.deepEqual([dbl.snapshots, dbl.last, dbl.total], [10, 5_120_000, 10_230_000]);
  assert.equal(dbl.total, 2 * dbl.last - 10_000);
  assert.deepEqual([bill(growing(200_000, 2)).snapshots, bill(growing(200_000, 2)).total], [5, 310_000]);
  assert.equal(bill(growing(160_000, 2)).total, 310_000);
  assert.equal(bill(fixed(160_000, 10_000)).total, 1_360_000);
});

t("sums: closed forms and bounds hold at every size", () => {
  for (const n of TOTALS) {
    const f = bill(fixed(n, 10_000));
    assert.equal(f.inLast, (f.snapshots + 1) / 2);
    for (const factor of FACTORS) assert.ok(bill(growing(n, factor)).inLast < factor / (factor - 1));
  }
  assert.equal(worstShare({ factor: 2 }, 1), 0.5);
  assert.ok(Math.abs(worstShare({ factor: 1.25 }, 1) - 0.2) < 1e-12);
  assert.equal(worstShare({ gap: 10_000 }, 1_000_000), 0.01);
});

t("sums: packing keeps the total and fills whole rows", () => {
  for (const factor of FACTORS) {
    const sizes = growing(1_000_000, factor), p = pack(sizes);
    assert.ok(Math.abs(p.reduce((x, y) => x + y.len, 0) - bill(sizes).inLast) < 1e-6);
    assert.ok(p.every((x) => x.from + x.len <= 1 + 1e-9));
  }
  for (const k of [1, 2, 5, 20]) {
    assert.ok(Math.abs(pairs(k, 99).flat().reduce((x, y) => x + y, 0) - (k + 1) / 2) < 1e-9, `k ${k}`);
  }
});

t("sums: the guided path", () => {
  let s = play(init(), { type: "predict", value: "two" });
  assert.ok(!s.revealed);
  s = play(s, at(10_000_000));
  assert.ok(s.revealed && s.done.long);
  s = play(s, { type: "pack" });
  assert.ok(s.packed && s.done.pack);
  s = play(s, { type: "gap", value: 100_000 }, { type: "factor", value: 1.25 });
  assert.ok(Object.values(s.done).every(Boolean));
  assert.ok(bill(fixed(10_000_000, 100_000)).total > 10 * bill(growing(10_000_000, 1.25)).total);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
