import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, LIMITS, PERIODS, START, THREADS, init, quotaOf, simulate, step,
  type Action, type Config, type State,
} from "../src/playgrounds/performance-cpu-limits-and-throttling/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sim = (c: Partial<Config> = {}) => simulate({ ...START, ...c });

test("quota: 8 threads spend a 2 CPU quota in 25 ms, then everything stops for 75", () => {
  const r = sim();
  assert.equal(quotaOf(START), 200);
  assert.deepEqual(r.running.slice(0, 26), [...Array(25).fill(8), 0]);
  assert.ok(r.running.slice(25, 100).every((n) => n === 0));
  assert.ok(r.stalled.slice(25, 100).every(Boolean));
  assert.ok(r.running[100] > 0, "the next period refills the quota");
  assert.equal(r.budget[100], 200);
});

test("quota: 37% of the limit on average, and p99 is 16 times the median", () => {
  const r = sim();
  assert.ok(Math.abs(r.used - 0.74) < 1e-9);
  assert.equal(Math.round((100 * r.used) / 2), 37);
  assert.equal(r.p50, 5);
  assert.equal(r.p99, 80);
  assert.equal(r.throttled, 5);
  assert.equal(r.periods, 49);
});

test("quota: no more threads than the limit means no throttling, at any limit and period", () => {
  for (const limit of LIMITS) for (const threads of THREADS) for (const period of PERIODS) {
    if (limit === 0 || threads <= limit) assert.equal(simulate({ limit, threads, period, burst: false }).throttled, 0, `${limit}/${threads}/${period}`);
  }
  const two = sim({ threads: 2 });
  assert.equal(two.p99, 8);
  assert.equal(two.refreshMs, 160);
  assert.ok(two.refreshMs > sim().refreshMs, "fewer threads: the refresh itself takes longer");
});

test("quota: without a limit the same burst hurts nobody, so the hardware was never the problem", () => {
  const r = sim({ limit: 0 });
  assert.equal(r.p99, 6);
  assert.equal(r.used, sim().used);
});

test("quota: a full burst allowance covers the refresh", () => {
  const r = sim({ burst: true });
  assert.equal(r.throttled, 0);
  assert.equal(r.p99, 6);
});

test("quota: a shorter period throttles more often, for less time each", () => {
  const long = sim(), short = sim({ period: 10 });
  assert.ok(short.throttled > long.throttled);
  assert.ok(short.p99 < long.p99);
});

test("quota: no period ever uses more than its quota", () => {
  for (const threads of THREADS) {
    const r = sim({ threads });
    for (let p = 0; p < r.running.length; p += 100) assert.ok(r.running.slice(p, p + 100).reduce((a, b) => a + b, 0) <= 200);
  }
});

test("quota: every request finishes, and the guided path meets the challenges", () => {
  assert.equal(sim().requests.length, 500);
  let s = run(init(), { type: "guess", value: "80" });
  assert.ok(!s.ran);
  s = run(s, { type: "run" }, { type: "guess", value: "5" });
  assert.equal(s.guess, "80");
  s = run(s, { type: "threads", value: 2 });
  assert.ok(CHALLENGES[0].met(s.run));
  s = run(s, { type: "threads", value: 8 }, { type: "burst", value: true });
  assert.ok(CHALLENGES[1].met(s.run) && !CHALLENGES[0].met(s.run));
  s = run(s, { type: "burst", value: false }, { type: "period", value: 10 });
  assert.ok(CHALLENGES[2].met(s.run));
  assert.equal(s.seen.length, 4);
  assert.equal(run(s, { type: "reset" }).seen.length, 0);
});
