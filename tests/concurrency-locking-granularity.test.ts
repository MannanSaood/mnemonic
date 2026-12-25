import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_CUTS, ANSWER, N, NO_CUTS, SHARE, count, init, left, lockOf, oneLock, revealed, run, simulate, step, verdict, type Action, type State } from "../src/playgrounds/concurrency-locking-granularity/model.ts";

const T = "concurrency-locking-granularity: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const cuts = (...at: number[]) => NO_CUTS.map((_, i) => at.includes(i));

test(T + "cuts number the locks, and shares add up", () => {
  assert.deepEqual(lockOf(cuts(0, 2)), [0, 1, 1, 2, 2, 2, 2, 2]);
  assert.equal(count(ALL_CUTS), N);
  for (const s of Object.values(SHARE)) assert.equal(s.reduce((a, b) => a + b), 100);
});

test(T + "one lock: held about 90% of the time, with a wait of several ms", () => {
  const r = oneLock("normal");
  assert.ok(r.locks[0].busy > 0.87 && r.locks[0].busy < 0.93, String(r.locks[0].busy));
  assert.ok(r.wait > 3.5, String(r.wait));
  assert.equal(r.twoLocks, 0);
  assert.equal(r.lost, 0);
});

test(T + "one cut beside the busy warehouse removes most of the waiting, a cut at the far end little", () => {
  const near = simulate(cuts(0), "normal", 1, "agreed").wait / oneLock("normal").wait;
  const far = simulate(cuts(6), "normal", 1, "agreed").wait / oneLock("normal").wait;
  const all = simulate(ALL_CUTS, "normal", 1, "agreed").wait / oneLock("normal").wait;
  assert.ok(near < 0.2, String(near));
  assert.ok(far > 0.6, String(far));
  assert.ok(near - all < 0.12, "six more cuts gain little");
  let s = play(init(), { type: "guess", guess: "eight" }, { type: "cut", at: 6 });
  assert.equal(revealed(s), false);
  assert.match(verdict(s).text, /Cut where the waiting is/);
  s = play(s, { type: "cut", at: 6 }, { type: "cut", at: 0 });
  assert.equal(revealed(s), true);
  assert.equal(ANSWER, "two");
  assert.equal(play(s, { type: "guess", guess: "two" }).guess, "eight", "no change after the answer");
});

test(T + "a cut between 2 and 3 makes moves take two locks, and the sender-first order gets stuck", () => {
  const s = play(init(), { type: "all", on: true });
  const r = run(s);
  assert.notEqual(r.stuckAt, null);
  assert.ok(r.lost > 1000);
  assert.match(verdict(s).text, /Stuck after/);
  const fixed = play(s, { type: "order", order: "agreed" });
  assert.equal(run(fixed).stuckAt, null);
  assert.equal(run(fixed).lost, 0);
  assert.ok(run(fixed).twoLocks > 40);
  assert.equal(run(play(init(), { type: "cut", at: 0 })).twoLocks, 0, "2 and 3 still share a lock");
});

test(T + "the agreed order never gets stuck, whatever the cuts", () => {
  for (let m = 0; m < 128; m += 5) {
    const c = NO_CUTS.map((_, i) => ((m >> i) & 1) === 1);
    const r = simulate(c, "normal", 1, "agreed");
    assert.equal(r.stuckAt, null);
    assert.equal(r.lost, 0);
  }
});

test(T + "flash sale: after the first cut, further cuts do nothing for the hot warehouse", () => {
  const one = simulate(cuts(0), "flash", 1, "agreed"), all = simulate(ALL_CUTS, "flash", 1, "agreed");
  assert.ok(Math.abs(one.wait - all.wait) < 0.1);
  assert.ok(all.locks[0].busy > 0.6);
});

test(T + "a shorter critical section beats any split", () => {
  const short = play(init(), { type: "hold", hold: 0.2 });
  assert.ok(run(short).wait < simulate(ALL_CUTS, "normal", 1, "agreed").wait);
  assert.ok(left(short) < 0.02);
  assert.equal(verdict(short).good, true);
  assert.equal(revealed(short), false, "the question is about splitting");
});

test(T + "tries are remembered once each, and reset clears them", () => {
  const s = play(init(), { type: "cut", at: 0 }, { type: "cut", at: 0 }, { type: "cut", at: 0 });
  assert.equal(s.tried.length, 2);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
