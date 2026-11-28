import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANSWER, APPEND_MS, BATCHES, COMPUTE_MS, LOCK_CEILING, SERIAL_OUTSIDE, SERIAL_WITH_LOCK, amdahl, baselineMs, best, gustafson,
  init, pointsFor, revealed, seriesKey, simulate, step, waitShare, type Action, type State,
} from "../src/playgrounds/amdahl-and-scaling/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, msg ?? `${a} not within ${tol} of ${b}`);

test("amdahl: the formula matches the textbook values", () => {
  near(amdahl(0.1, 1e9), 10, 1e-6);
  near(amdahl(0.05, 1e9), 20, 1e-6);
  near(amdahl(0.1, 16), 6.4, 0.01);
  near(gustafson(0.1, 16), 14.5, 1e-9);
  near(amdahl(0, 8), 8, 1e-9);
});

test("amdahl: one worker reproduces the baseline and the serial shares", () => {
  const one = simulate(1, "lock", "fixed");
  assert.equal(one.total, baselineMs(BATCHES));
  assert.equal(one.speedup, 1);
  assert.equal(one.waitMs, 0);
  near(SERIAL_OUTSIDE, 80 / 2192, 1e-9);
  near(SERIAL_WITH_LOCK, 272 / 2192, 1e-9);
});

test("amdahl: scenario 1, 16 workers with one lock give about 4x, far below 16x and below the outside-only Amdahl curve", () => {
  const s = run(init(), { type: "guess", guess: "near16" }, { type: "workers", n: 16 });
  assert.ok(revealed(s));
  assert.equal(ANSWER, "under4");
  assert.ok(s.last.speedup < 4.5 && s.last.speedup > 3.5, `got ${s.last.speedup}`);
  assert.ok(s.last.speedup < amdahl(SERIAL_OUTSIDE, 16) / 2);
  assert.ok(waitShare(s.last) > 0.5, "most worker time is spent queueing");
  assert.equal(step(s, { type: "guess", guess: "under4" }).guess, "near16", "guess is locked once revealed");
});

test("amdahl: with the lock, throughput peaks and then falls as workers are added", () => {
  const sp = [1, 2, 4, 8, 16, 32].map((n) => simulate(n, "lock", "fixed").speedup);
  const peak = Math.max(...sp);
  assert.equal(sp.indexOf(peak), 3, "best at 8 workers");
  assert.ok(sp[4] < peak && sp[5] < sp[4], `16 and 32 workers are slower: ${sp.map((v) => v.toFixed(2))}`);
  assert.ok(simulate(32, "lock", "fixed").total > simulate(8, "lock", "fixed").total * 2);
});

test("amdahl: scenario 2, with free handoffs the lock gives a flat ceiling, not a drop", () => {
  const s = run(init(), { type: "handoff", on: false }, { type: "sweep" });
  const pts = pointsFor(s, seriesKey("lock", "fixed", false));
  assert.equal(pts.length, 8);
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].speedup >= pts[i - 1].speedup - 1e-9, "never falls");
  near(pts[pts.length - 1].speedup, LOCK_CEILING, 0.01);
  assert.ok(LOCK_CEILING < 1 / SERIAL_WITH_LOCK, "a lock overlaps with pricing, so the ceiling sits under Amdahl's limit");
  // The lock is busy back to back: its total hold time is the whole append work.
  near(simulate(32, "lock", "fixed", false).lockMs, BATCHES * APPEND_MS, 1e-9);
});

test("amdahl: scenario 3, own buffers and one merge keep climbing and follow Amdahl for the new serial part", () => {
  const s = run(init(), { type: "mode", mode: "local" }, { type: "sweep" });
  const pts = pointsFor(s, seriesKey("local", "fixed", true));
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].speedup > pts[i - 1].speedup, "always faster with more workers");
  const at32 = simulate(32, "local", "fixed");
  assert.ok(at32.speedup > 13, `got ${at32.speedup}`);
  assert.ok(at32.speedup > simulate(32, "lock", "fixed").speedup * 5);
  assert.equal(at32.waitMs, 0);
  const sNew = (80 + BATCHES * 0.25) / simulate(1, "local", "fixed").total;
  near(at32.speedup, amdahl(sNew, 32), 0.5);
});

test("amdahl: scenario 4, growing the job hides the fixed serial part but not the lock", () => {
  const localGrow = simulate(32, "local", "grow");
  const lockGrow = simulate(32, "lock", "grow");
  assert.ok(localGrow.speedup > 20, `own buffers, growing job: ${localGrow.speedup}`);
  assert.ok(localGrow.speedup > simulate(32, "local", "fixed").speedup);
  const sPar = (80 + localGrow.batches * 0.25) / localGrow.total;
  near(localGrow.speedup, gustafson(sPar, 32), 0.5);
  assert.ok(lockGrow.speedup < 3, `lock, growing job: ${lockGrow.speedup}`);
  // With one worker per 16 batches, run time stays almost flat for own buffers...
  assert.ok(localGrow.total < simulate(1, "local", "grow").total * 1.3);
  // ...but explodes when every batch must pass the lock.
  assert.ok(lockGrow.total > simulate(1, "lock", "grow").total * 10);
});

test("amdahl: the reader's points, best and reset", () => {
  let s = run(init(), { type: "more" }, { type: "more" }, { type: "more" }, { type: "more" });
  assert.equal(s.n, 12);
  s = run(s, { type: "fewer" });
  assert.equal(s.n, 8);
  s = run(s, { type: "workers", n: 32 });
  const b = best(pointsFor(s, seriesKey("lock", "fixed", true)))!;
  assert.equal(b.n, 8);
  assert.equal(s.points.filter((p) => p.n === 12).length, 1, "re-running a count replaces its point");
  s = run(s, { type: "workers", n: 99 });
  assert.equal(s.n, 32);
  const r = step(s, { type: "reset" });
  assert.deepEqual(r, init());
  assert.equal(COMPUTE_MS, 30);
});

test("amdahl: every timeline segment is well formed and the lock is never held twice at once", () => {
  for (const mode of ["lock", "local"] as const) {
    for (const n of [1, 4, 16, 32]) {
      const sim = simulate(n, mode, "fixed");
      for (const seg of sim.segs) {
        assert.ok(seg.t1 > seg.t0 && seg.w >= 0 && seg.w < n);
        assert.ok(seg.t1 <= sim.total + 1e-9);
      }
      const holds = sim.segs.filter((x) => x.kind === "lock").sort((a, b) => a.t0 - b.t0);
      for (let i = 1; i < holds.length; i++) assert.ok(holds[i].t0 >= holds[i - 1].t1 - 1e-9);
      assert.equal(sim.segs.filter((x) => x.kind === "compute").length, BATCHES);
    }
  }
});
