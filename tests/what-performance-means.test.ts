import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FIXED_MS, HIT_MS, PER_IMAGE_MS, START, TARGET, analyse, cheapest, delta, erlangC, init, meets, revealed, step,
  type Action, type Config, type State,
} from "../src/playgrounds/what-performance-means/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const cfg = (c: Partial<Config>): Config => ({ ...START, ...c });

test("wpm: Erlang C basics", () => {
  assert.ok(Math.abs(erlangC(1, 0.7) - 0.7) < 1e-12, "one server: P(wait) = ρ");
  assert.equal(erlangC(2, 2), 1);
  assert.ok(erlangC(10, 5) < 0.05);
});

test("wpm: with nothing waiting, response time is the service time", () => {
  const r = analyse(cfg({ rate: 20, workers: 12 }));
  assert.ok(Math.abs(r.p50! - (FIXED_MS + PER_IMAGE_MS)) < 1, "p50 ≈ one batch of one");
  assert.ok(r.parts.queue < 0.5);
  assert.equal(r.parts.fill, 0);
});

test("wpm: batching 1 → 8 raises capacity and efficiency, and p99 gets worse (the prediction)", () => {
  const one = analyse(cfg({})), eight = analyse(cfg({ batch: 8 }));
  assert.ok(eight.capacity > 3 * one.capacity);
  assert.ok(eight.workPerImage < one.workPerImage / 3);
  assert.ok(eight.util < one.util, "same work, fewer GPU-ms");
  assert.ok(eight.p99! > one.p99! * 1.4);
  assert.ok(one.p99! > 60 && one.p99! < 100);
  assert.ok(eight.p99! > 110 && eight.p99! < 150);
  assert.equal(delta(one, eight, "capacity"), "better");
  assert.equal(delta(one, eight, "p99"), "worse");
  assert.equal(delta(one, eight, "perMillion"), "same", "same workers, same traffic, same bill");
});

test("wpm: batching at low traffic is a latency trap: the batch takes long to fill", () => {
  const r = analyse(cfg({ rate: 20, workers: 3, batch: 8 }));
  assert.ok(r.parts.fill > 150, "half of 7 / 20 s");
  assert.ok(r.p99! > TARGET.p99);
  const busy = analyse(cfg({ rate: 200, workers: 3, batch: 8 }));
  assert.ok(busy.parts.fill < 20);
});

test("wpm: a cache cuts p50 to the hit time but p99 belongs to the misses", () => {
  const off = analyse(cfg({ workers: 4 , batch: 4 })), on = analyse(cfg({ workers: 4, batch: 4, cache: true }));
  assert.ok(Math.abs(on.p50! - HIT_MS) < 0.5);
  assert.ok(off.p50! > 50);
  assert.ok(on.p99! > 0.5 * off.p99!, "p99 moves much less than p50");
  assert.ok(on.p50! < off.p50! / 10);
  assert.ok(on.perHour > off.perHour, "the cache costs money");
});

test("wpm: past capacity the queue never drains; a limit bounds latency by failing requests", () => {
  const over = analyse(cfg({ rate: 400, workers: 3, batch: 8 }));
  assert.equal(over.unbounded, true);
  assert.equal(over.p99, null);
  assert.ok(over.served < over.capacity + 1);
  const shed = analyse(cfg({ rate: 400, workers: 3, batch: 8, limit: true }));
  assert.ok(shed.p99! < 300);
  assert.ok(shed.rejected > 0.3);
});

test("wpm: the stakeholder target needs a workload: the same setup passes at 200 and fails at 260", () => {
  const ok = analyse(cfg({ workers: 3, batch: 8 }));
  assert.ok(meets(ok));
  const busier = analyse(cfg({ rate: 260, workers: 3, batch: 8 }));
  assert.equal(meets(busier), false);
});

test("wpm: the cheapest passing setup beats the obvious ones", () => {
  const best = cheapest();
  assert.ok(meets(best));
  const naive = analyse(cfg({}));
  assert.ok(meets(naive), "10 workers, no batching meets it too");
  assert.ok(best.perMillion! < naive.perMillion! / 3, "for less than a third of the price");
  assert.ok(best.config.batch > 1 && best.config.cache, "it uses batching and the cache");
});

test("wpm: guided scenarios complete every challenge", () => {
  let s = run(init(), { type: "guess", value: "capacity-up-p99-up" });
  assert.equal(revealed(s), false);
  // Scenario 1: batch 1 → 8 at 10 workers.
  s = run(s, { type: "batch", value: 8 });
  assert.equal(revealed(s), true);
  assert.ok(s.done.includes("target"));
  assert.ok(s.done.includes("tradeoff"));
  // Scenario 2: cut workers and turn on the cache to reach the cheapest setup.
  const b = cheapest().config;
  s = run(s, { type: "cache", on: b.cache }, { type: "batch", value: b.batch }, { type: "workers", value: b.workers });
  assert.ok(s.done.includes("cheapest"));
  // Scenario 3: traffic doubles; the queue limit keeps p99 bounded on 2 workers.
  s = run(s, { type: "workers", value: 2 }, { type: "rate", value: 400 });
  assert.equal(s.runs[0].p99 === null || s.runs[0].p99! > 300, true, "without a limit it misses");
  s = run(s, { type: "batch", value: 8 }, { type: "limit", on: true });
  assert.ok(s.runs[0].rejected > 0.01);
  assert.deepEqual(s.done, ["target", "cheapest", "tradeoff", "shed"]);
  assert.equal(run(s, { type: "reset" }).done.length, 0);
});

test("wpm: inputs are clamped and repeated settings do not add runs", () => {
  let s = run(init(), { type: "workers", value: 99 }, { type: "rate", value: 5 }, { type: "batch", value: 3 });
  assert.equal(s.config.workers, 12);
  assert.equal(s.config.rate, 20);
  assert.equal(s.config.batch, 1);
  const n = s.runs.length;
  s = run(s, { type: "workers", value: 12 });
  assert.equal(s.runs.length, n);
});
