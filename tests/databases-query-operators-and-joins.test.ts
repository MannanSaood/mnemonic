import { test } from "node:test";
import assert from "node:assert/strict";
import { FILE, JOINS, PAID, SIZES, TRACES, choose, cost, execute, init, spills, step, summary, times, trace, type Action, type State } from "../src/playgrounds/databases-query-operators-and-joins/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const RUN: Action = { type: "run" };
const plain = { index: false, sorted: false }, indexed = { index: true, sorted: false };

test("joins: a plan for 1 line that meets 100,000 is about 90,000 times too expensive", () => {
  const s = run(init(), { type: "guess", guess: "huge" }, RUN);
  assert.equal(s.revealed, true);
  assert.deepEqual(s.last, { join: "loop", expected: 1, actual: 100_000, steps: 100_000_100_000, best: "hash", bestSteps: 1_100_000 });
  assert.match(summary(s)!, /planned for 1 line and got 100,000 lines.*100,000,100,000 steps\. A hash join needs 1,100,000.*90,909 times/);
});

test("joins: with an index the same mistake costs about twice the work", () => {
  const s = run(init(), RUN, { type: "index", on: true }, RUN);
  assert.equal(s.last!.join, "loop");
  assert.equal(s.last!.steps, 2_100_000);
  assert.equal(times(s.last!).toFixed(1), "1.9");
  assert.match(summary(s)!, /worst run so far was 90,909 times/);
});

test("joins: a right estimate gives the best join at every size", () => {
  for (let i = 0; i < SIZES.length; i++) {
    const s = run(init(), { type: "expected", i }, { type: "actual", i }, RUN);
    assert.equal(times(s.last!), 1);
    assert.match(summary(s)!, /no other join needs fewer/);
  }
});

test("joins: each method wins somewhere", () => {
  assert.equal(choose(100, indexed), "loop");
  assert.equal(choose(100_000, indexed), "hash");
  assert.equal(choose(1_000_000, { index: true, sorted: true }), "merge");
  assert.equal(cost("merge", 1_000_000, { index: true, sorted: true }), 2_000_000);
  assert.equal(cost("hash", 1_000_000, plain), 6_000_000);
  assert.equal(spills(100_000), false);
  assert.equal(spills(1_000_000), true);
  assert.equal(cost("loop", 100, indexed), 2_100);
});

test("joins: the row-by-row version matches the formulas and all joins find the same rows", () => {
  const found = (j: (typeof JOINS)[number]) => TRACES[j].flatMap((t) => t.match ?? []).sort();
  for (const j of JOINS) assert.deepEqual(found(j), ["R2", "R5", "R7", "R8"]);
  assert.equal(TRACES.loop.length, cost("loop", FILE.length, plain, PAID.length));
  assert.equal(TRACES.hash.length, cost("hash", FILE.length, plain, PAID.length));
  assert.equal(TRACES.merge.length, cost("merge", FILE.length, { index: true, sorted: true }, PAID.length));
  assert.deepEqual([TRACES.loop.length, TRACES.hash.length, TRACES.merge.length], [36, 12, 12]);
  assert.deepEqual(trace("merge", ["R0", "R2"], ["R1", "R2"]).flatMap((t) => t.match ?? []), ["R2"]);
});

test("joins: stepping stops at the end, a changed input clears the run, reset starts over", () => {
  let s = run(init(), { type: "small", join: "hash" }, { type: "next" });
  assert.equal(s.at, 1);
  s = run(s, { type: "end" }, { type: "next" });
  assert.equal(s.at, 12);
  s = run(s, { type: "small", join: "merge" });
  assert.equal(s.at, 0);
  assert.equal(run(s, RUN, { type: "actual", i: 99 }).last, null);
  assert.equal(execute(run(s, { type: "actual", i: 99 })).actual, 1_000_000);
  assert.deepEqual(run(s, RUN, { type: "reset" }), init());
});
