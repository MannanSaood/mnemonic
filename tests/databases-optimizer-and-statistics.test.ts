import { test } from "node:test";
import assert from "node:assert/strict";
import { BEST_TOTAL, CROSSOVER, best, choose, estimate, execute, init, step, summary, totalReads, type Action, type State } from "../src/playgrounds/databases-optimizer-and-statistics/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const RUN: Action = { type: "run" };

test("optimizer: bad estimates turn into nested loops with 100,000 lookups", () => {
  const s = run(init(), { type: "guess", guess: "same" }, RUN);
  assert.equal(s.revealed, true);
  assert.deepEqual(s.last!.import, { plan: "loop", estimate: 1, reads: 400_000 });
  assert.deepEqual(s.last!.japan, { plan: "loop", estimate: 1000, reads: 400_000 });
  assert.deepEqual(s.last!.customer, { plan: "loop", estimate: 50, reads: 200 });
  assert.equal(totalReads(s.last!), 800_200);
  assert.match(summary(s)!, /visited 800,200 pages.*best plans need 50,200.*Tonight's import, estimate 1, really 100,000; Yen in Japan/);
});

test("optimizer: ANALYZE repairs the import and leaves the correlated columns wrong", () => {
  const s = run(init(), RUN, { type: "analyze" }, RUN);
  assert.equal(s.last!.import.plan, "hash");
  assert.equal(s.last!.japan.plan, "loop");
  assert.equal(totalReads(s.last!), 425_200);
});

test("optimizer: CREATE STATISTICS works only after the next ANALYZE", () => {
  let s = run(init(), RUN, { type: "analyze" }, { type: "create" });
  assert.equal(estimate(s, "japan"), 1000);
  s = run(s, { type: "analyze" }, RUN);
  assert.equal(estimate(s, "japan"), 100_000);
  assert.equal(totalReads(s.last!), BEST_TOTAL);
  assert.equal(BEST_TOTAL, 50_200);
  assert.match(summary(s)!, /first run visited 800,200.*this one 50,200\. Every plan is now the best/);
});

test("optimizer: turning nested loops off hides the symptom and hurts the small query", () => {
  const s = run(init(), RUN, { type: "loop", allowed: false }, RUN);
  assert.equal(s.last!.customer.reads, 25_000);
  assert.equal(best("customer"), 200);
  assert.equal(totalReads(s.last!), 75_000);
  assert.equal(s.last!.import.estimate, 1);
  assert.match(summary(s)!, /reads all 25,000 pages instead of 200/);
});

test("optimizer: the switch is at 6,250 rows; repairs clear old results; guess locks; reset", () => {
  assert.equal(CROSSOVER, 6250);
  assert.equal(choose(6249, true), "loop");
  assert.equal(choose(6250, true), "hash");
  assert.equal(execute(init(), "customer").reads, best("customer"));
  const s = run(init(), RUN, { type: "analyze" });
  assert.equal(s.last, null);
  assert.equal(summary(s), null);
  assert.equal(step(s, { type: "guess", guess: "ten" }).guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
