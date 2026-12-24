import { test } from "node:test";
import assert from "node:assert/strict";
import { CAPACITY, CLIENTS, blipFailure, challengeDone, herd, init, simulate, step, worstCase, type Action, type State } from "../src/playgrounds/reliability-retry-storms-and-backoff/model.ts";

const run = (tries: number[], fault = 5, budget = false) => simulate({ tries, fault, budget });
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("retry storm: attempts multiply through the layers", () => {
  assert.equal(worstCase([3, 3, 3]), 27);
  assert.equal(run([3, 3, 3]).peak, 2700);
  assert.equal(run([1, 3, 3]).peak, 900);
  assert.equal(run([1, 1, 3]).peak, 300);
});

test("retry storm: a 5 s stall never ends with three layers, and ends with one", () => {
  assert.equal(run([3, 3, 3]).recovery, null);
  assert.equal(run([1, 1, 3]).recovery, 6);
  assert.equal(run([3, 1, 1]).recovery, 6, "which layer retries does not change the load");
  assert.equal(run([1, 1, 1]).recovery, 1);
});

test("retry storm: a short stall is hidden, one second more tips it over", () => {
  assert.equal(run([3, 3, 3], 2).failedUsers, 0);
  assert.equal(run([1, 1, 1], 2).failedUsers, 135);
  assert.equal(run([3, 3, 3], 3).recovery, null);
});

test("retry storm: a budget keeps the load near normal even with three layers", () => {
  const r = run([3, 3, 3], 5, true);
  assert.equal(r.recovery, 1);
  assert.ok(r.peak < CAPACITY / 2, `peak ${r.peak}`);
  assert.equal(run([1, 1, 3], 5, true).peak, 119);
});

test("retry storm: one retrying layer already hides random failures", () => {
  assert.ok(Math.abs(blipFailure([1, 1, 3]) - 1e-6) < 1e-12);
  assert.ok(Math.abs(blipFailure([1, 1, 1]) - 0.01) < 1e-12);
});

test("retry storm: only jitter breaks up a crowd that failed together", () => {
  assert.equal(herd("fixed").peakAfter, CLIENTS);
  assert.equal(herd("doubling").peakAfter, CLIENTS);
  const j = herd("jitter");
  assert.ok(j.peakAfter <= 70 && j.allIn! < 8);
  assert.ok(herd("doubling").allIn! > herd("fixed").allIn!, "synchronised doubling is even slower here");
});

test("retry storm: the challenges can be completed, and reset clears them", () => {
  let s = play(init(), { type: "predict", value: "never" }, { type: "start" });
  assert.equal(play(s, { type: "predict", value: "soon" }).prediction, "never");
  s = play(s, { type: "set", patch: { fault: 3 } });
  assert.ok(challengeDone(s, "stuck"));
  s = play(s, { type: "set", patch: { fault: 5, budget: true } });
  assert.ok(challengeDone(s, "budget"));
  assert.ok(!challengeDone(s, "one"));
  s = play(s, { type: "set", patch: { fault: 10 } }, { type: "tries", layer: 0, n: 1 }, { type: "tries", layer: 1, n: 1 });
  assert.ok(challengeDone(s, "one"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
