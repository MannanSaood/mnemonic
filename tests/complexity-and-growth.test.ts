import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAP_FAST, CAP_QUADRATIC, DUP_RATE, IDX_100K, SIZES, START, WINDOW_S,
  cost, dataset, dedupe, duration, f, firstMiss, fits, init, match, mergeSort, passSteps, revealed, runPass, sizeOf, step, summary,
  type Action, type State,
} from "../src/playgrounds/complexity-and-growth/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const size = (n: number): Action => ({ type: "size", idx: SIZES.indexOf(n as (typeof SIZES)[number]) });

test("growth: the generated night has the promised shape", () => {
  const ds = dataset(2_000);
  assert.equal(ds.invoices.length, 2_000);
  assert.equal(ds.deliveries.length, 2_000);
  assert.equal(new Set(ds.invoices.map((i) => i.id)).size, 2_000, "invoice ids are unique");
  const unique = new Set(ds.deliveries.map((d) => d.eventId)).size;
  assert.equal(unique, 2_000 - Math.floor(2_000 * DUP_RATE), "5% of deliveries are retries");
  assert.deepEqual(dataset(2_000), ds, "deterministic");
});

test("growth: every version matches exactly the same payments", () => {
  for (const n of [100, 1_000, 3_000]) {
    const ds = dataset(n);
    const a = dedupe(ds.deliveries, "set"), b = dedupe(ds.deliveries, "list");
    assert.deepEqual(a.unique, b.unique, "a list and a set drop the same retries");
    const outs = (["scan", "sort", "index"] as const).map((v) => match(a.unique, ds.invoices, v).out);
    assert.equal(outs[0], outs[1]);
    assert.equal(outs[1], outs[2]);
    // Orphans (closed invoices) are the only payments left unmatched: about 2%.
    const unmatched = a.unique.length - outs[0];
    assert.ok(unmatched > 0 && unmatched < a.unique.length * 0.05, `n ${n}: ${unmatched} unmatched`);
  }
});

test("growth: merge sort sorts and counts about n log2 n comparisons", () => {
  const ds = dataset(5_000);
  const { sorted, steps } = mergeSort(ds.invoices.map((i) => i.id));
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i - 1] <= sorted[i]);
  assert.ok(steps <= f("nlogn", 5_000) && steps > 0.8 * f("nlogn", 5_000), `${steps}`);
});

test("growth: counted steps stay within a constant factor of each formula", () => {
  for (const n of [300, 1_000, 3_000]) {
    const scan = runPass("match-scan", n).steps / (n * n);
    assert.ok(scan > 0.4 && scan < 0.55, `scan ${scan}: about n²/2 (average half the list, misses scan all of it)`);
    const list = runPass("dedupe-list", n).steps / (n * n);
    assert.ok(list > 0.4 && list < 0.55, `list ${list}`);
  }
  for (const n of [1_000, 10_000, 30_000]) {
    const sort = runPass("match-sort", n).steps / f("nlogn", n);
    assert.ok(sort > 1.5 && sort < 2.2, `sort ${sort}: two sorts plus one walk`);
    const idx = runPass("match-index", n).steps / n;
    assert.ok(idx > 1.9 && idx <= 2, `index ${idx}: one insert per invoice, one lookup per payment`);
    const set = runPass("dedupe-set", n).steps / n;
    assert.ok(set > 1.9 && set <= 2, `set ${set}`);
  }
});

test("growth: 10x the rows is about 100x the steps for the scan, measured, and about 10x for the index", () => {
  const scan = runPass("match-scan", 3_000).steps / runPass("match-scan", 300).steps;
  assert.ok(scan > 90 && scan < 110, `scan ${scan}`);
  const idx = runPass("match-index", 30_000).steps / runPass("match-index", 3_000).steps;
  assert.ok(Math.abs(idx - 10) < 0.2, `index ${idx}`);
  const sort = runPass("match-sort", 30_000).steps / runPass("match-sort", 3_000).steps;
  assert.ok(sort > 10 && sort < 13, `sort ${sort}: a little more than 10x`);
});

test("growth: passes past their cap are projected, and the projection continues the measured curve", () => {
  assert.equal(passSteps("match-scan", CAP_QUADRATIC).measured, true);
  assert.equal(passSteps("match-scan", 10_000).measured, false);
  assert.equal(passSteps("match-index", CAP_FAST).measured, true);
  assert.equal(passSteps("match-index", 100_000).measured, false);
  assert.throws(() => runPass("match-scan", 10_000));
  const p = passSteps("match-scan", 30_000).steps / passSteps("match-scan", 3_000).steps;
  assert.ok(Math.abs(p - 100) < 1e-6);
});

test("growth: today's job is fine in every version; the scan misses the window at 100x", () => {
  const n0 = SIZES[START];
  assert.equal(n0, 10_000);
  for (const v of ["scan", "sort", "index"] as const) assert.ok(fits(cost(v, "set", n0)));
  const today = cost("scan", "set", n0).seconds;
  assert.ok(today > 0.3 && today < 0.7, `about half a second today: ${today}`);
  const x10 = cost("scan", "set", 100_000).seconds / today;
  assert.ok(x10 > 95 && x10 < 105, "the predict answer: 10x the rows, about 100x the time");
  assert.ok(cost("scan", "set", 100_000).seconds < 60, "about 50 seconds at 10x");
  assert.ok(!fits(cost("scan", "set", 1_000_000)), "over an hour at 100x");
  assert.equal(firstMiss("scan", "set"), 1_000_000);
  assert.equal(firstMiss("index", "set"), null);
  assert.equal(firstMiss("sort", "set"), null);
  assert.ok(cost("index", "set", 10_000_000).seconds < 1, "10 million payments in under a second");
  assert.ok(cost("sort", "set", 10_000_000).seconds < 10);
});

test("growth: the hidden `in list` makes every version quadratic, and its pass dominates", () => {
  const c = cost("index", "list", 1_000_000);
  assert.equal(c.growth, "n2");
  assert.ok(!fits(c), "the index version misses the window too");
  assert.equal(firstMiss("index", "list"), 1_000_000);
  assert.equal(firstMiss("sort", "list"), 1_000_000);
  const share = c.passes[0].steps / c.steps;
  assert.ok(share > 0.999, `the dedupe pass is ${share} of the work: the lower-order term vanishes`);
  assert.equal(cost("index", "set", 1_000_000).growth, "n");
  assert.equal(cost("sort", "set", 1_000_000).growth, "nlogn");
});

test("growth: the scenarios play out (predict, miss, break, fix)", () => {
  let s = init();
  assert.equal(sizeOf(s), 10_000);
  assert.equal(revealed(s), false);
  s = run(s, { type: "predict", value: "100x" }, { type: "predict", value: "10x" });
  assert.equal(s.prediction, "100x", "the first prediction sticks");
  s = run(s, size(100_000));
  assert.ok(revealed(s));
  assert.equal(SIZES[IDX_100K], 100_000);
  s = run(s, size(300_000), size(1_000_000));
  assert.ok(s.done.miss, "stepping from 300k to 1M finds the first miss");
  assert.ok(!s.done.break);
  s = run(s, { type: "dedupe", value: "list" });
  assert.ok(s.broke && s.done.break, "a list dedupe at 1M breaks the index version");
  assert.ok(!s.done.fix);
  s = run(s, size(10_000_000));
  assert.ok(!s.done.fix, "still a list");
  s = run(s, { type: "dedupe", value: "set" });
  assert.ok(s.done.fix, "a set at 10M fixes it");
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("growth: the size action clamps and ignores no-ops", () => {
  const s = init();
  assert.equal(step(s, { type: "size", idx: START }), s);
  assert.equal(run(s, { type: "size", idx: 99 }).sizeIdx, SIZES.length - 1);
  assert.equal(run(s, { type: "size", idx: -3 }).sizeIdx, 0);
  assert.equal(step(s, { type: "dedupe", value: "set" }), s);
});

test("growth: the closing sentence uses the reader's numbers", () => {
  const s = run(init(), size(1_000_000));
  const line = summary(s);
  assert.match(line, /from 10,000 to 1,000,000 payments \(100x the rows\)/);
  assert.match(line, /scan version went from \d+ ms to 1\.3 h \(10,000x\)/);
  assert.match(line, /factor squared/);
  const broken = summary(run(s, { type: "dedupe", value: "list" }));
  assert.match(broken, /in list/);
  assert.match(broken, /O\(n²\) too/);
});

test("growth: durations read naturally", () => {
  assert.equal(duration(0.00005), "50 µs");
  assert.equal(duration(0.48), "480 ms");
  assert.equal(duration(48.3), "48 s");
  assert.equal(duration(WINDOW_S * 1.3), "1.3 h");
  assert.equal(duration(5.6 * 86400), "5.6 days");
});
