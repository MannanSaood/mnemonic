import { test } from "node:test";
import assert from "node:assert/strict";
import { FILES, SIZES, START, distinct, evaluate, init, missRate, step, type Action, type Setup, type State } from "../src/playgrounds/performance-caching-and-buffering/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, eps = 0.02) => assert.ok(Math.abs(a - b) <= eps * Math.abs(b), `${a} is not close to ${b}`);
const at = (p: Partial<Setup>) => evaluate({ ...START, ...p });

test("caching: the hit rates agree with a real LRU cache on a random trace", () => {
  const cdf: number[] = [];
  let sum = 0, x = 7, miss = 0;
  for (let i = 0; i < FILES; i++) cdf.push((sum += (i + 1) ** -1.3));
  const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return (x / 2 ** 32) * sum; };
  const cache = new Map<number, true>(), n = 60_000, warm = 20_000;
  for (let i = 0; i < n; i++) {
    const u = rnd();
    let lo = 0, hi = FILES - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < u) lo = m + 1; else hi = m; }
    if (!cache.delete(lo)) { if (i >= warm) miss++; if (cache.size >= 1000) cache.delete(cache.keys().next().value!); }
    cache.set(lo, true);
  }
  near(miss / (n - warm), missRate(1000), 0.08);
});

test("caching: one more percent of hits halves the lookups in the database", () => {
  near(1 - missRate(5000), 0.981, 0.001);
  near(1 - missRate(7000), 0.991, 0.001);
  near(at({}).loads, 78);
  near(at({ size: 7000 }).loads, 37);
  SIZES.reduce((a, b) => { assert.ok(missRate(b) < missRate(a)); return b; });
});

test("caching: faster hits change the mean by about one percent", () => {
  near(at({}).meanUs, 398, 0.005);
  near(at({ fastHits: true }).meanUs, 393, 0.005);
  assert.equal(at({ fastHits: true }).busy, at({}).busy);
});

test("buffering: twice the traffic needs 7.1 connections, and the buffer makes it fit", () => {
  near(at({ doubled: true }).busy, 7.1);
  assert.ok(at({ doubled: true, size: 7000 }).busy > 5);
  const r = at({ doubled: true, size: 7000, flush: "1" });
  near(r.busy, 1.52);
  assert.equal(r.writes, 1);
  near(r.rows, 992);
  near(distinct(1e9), FILES, 1e-6);
});

test("buffering: a crash loses what was not flushed, and nothing without a buffer", () => {
  let s = step(init(), { type: "crash" });
  assert.equal(s.lost?.updates, 0);
  s = run(s, { type: "set", patch: { doubled: true, flush: "1" } }, { type: "crash" });
  near(s.lost!.updates, 992);
  const rare = run(s, { type: "set", patch: { flush: "0.1" } }, { type: "crash" });
  near(rare.lost!.updates, 200);
});

test("caching: the guided scenarios reach every goal, the guess locks, reset clears", () => {
  const s = run(init(), { type: "guess", value: "one" }, { type: "set", patch: { size: 7000 } }, { type: "guess", value: "half" },
    { type: "set", patch: { doubled: true, flush: "0.1" } });
  assert.equal(s.guess, "one");
  assert.deepEqual([...s.goals].sort(), ["careful", "fits", "half"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
