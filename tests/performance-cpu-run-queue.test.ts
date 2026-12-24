import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, RATE, RUN_MS, SIZES, WORK, init, revealed, simulate, step,
  type Action, type Config, type State,
} from "../src/playgrounds/performance-cpu-run-queue/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sim = (c: Partial<Config>) => simulate({ size: 2, cpus: 4, batch: "off", ...c });
const pct = (x: number) => Math.round(x * 100);

test("run queue: every batch size gives the same work and the same 40% utilisation", () => {
  for (const size of SIZES) {
    const r = sim({ size });
    assert.equal(pct(r.util), 40, `size ${size}`);
    assert.equal(r.deliveries.length, (RATE * RUN_MS) / 1000);
    assert.ok(r.deliveries.every((d) => d.end - d.start === WORK));
  }
});

test("run queue: only the wait tells the runs apart", () => {
  assert.equal(sim({ size: 2 }).worst, 0);
  assert.equal(sim({ size: 4 }).worst, 0);
  assert.equal(sim({ size: 8 }).worst, 4);
  assert.equal(sim({ size: 16 }).worst, 12);
  const r = sim({ size: 32 });
  assert.equal(r.worst, 28, "8 rounds on 4 CPUs: the last round waits 7 x 4 ms");
  assert.equal(r.p99, 28);
  assert.equal(r.p50, 12);
  assert.equal(r.p99Total, 32);
  assert.equal(r.maxQueue, 28, "32 awake, 4 running");
});

test("run queue: pinned to two CPUs, the host average hides two busy CPUs", () => {
  const r = sim({ size: 4, cpus: 2 });
  assert.equal(pct(r.util), 40);
  assert.deepEqual(r.perCpu.map(pct), [80, 80, 0, 0]);
  assert.equal(r.worst, 4);
});

test("run queue: 100% utilisation without waiting, when the rest gives way", () => {
  const nice = sim({ batch: "nice" });
  assert.equal(nice.util, 1);
  assert.equal(nice.worst, 0);
});

test("run queue: no CPU is idle while a delivery waits for it", () => {
  for (const size of SIZES) for (const batch of ["off", "nice"] as const) {
    const r = sim({ size, batch });
    r.queues.forEach((q, t) => { if (q.some((x) => x.length)) assert.ok(r.lanes.every((l) => l[t] !== 0), `size ${size} at ${t}`); });
  }
});

test("run queue: the histogram counts every delivery", () => {
  const r = sim({ size: 32 });
  assert.equal(r.hist.reduce((a, b) => a + b.count, 0), r.deliveries.length);
});

test("run queue: the guided path meets the challenges", () => {
  let s = run(init(), { type: "guess", value: "28" });
  assert.ok(!revealed(s));
  s = run(s, { type: "size", value: 32 });
  assert.ok(revealed(s) && CHALLENGES[0].met(s.run));
  s = run(s, { type: "guess", value: "0" });
  assert.equal(s.guess, "28");
  s = run(s, { type: "size", value: 4 }, { type: "cpus", value: 2 });
  assert.ok(CHALLENGES[1].met(s.run));
  s = run(s, { type: "cpus", value: 4 }, { type: "batch", value: "nice" });
  assert.ok(CHALLENGES[2].met(s.run));
  assert.equal(run(s, { type: "reset" }).seen.length, 1);
});
