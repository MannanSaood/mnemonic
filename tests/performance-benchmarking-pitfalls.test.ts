import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BENCHES, FREEZES, PLANNED, honest, init, loadTest, lookup, percentile, priceNs, report, step, type Action, type State,
} from "../src/playgrounds/performance-benchmarking-pitfalls/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("benchmarks: with an unused result, ten times the work takes the same time", () => {
  assert.equal(priceNs(120, false), priceNs(1200, false));
  assert.ok(priceNs(1200, true) / priceNs(120, true) > 9.9);
});

test("benchmarks: the keys decide the hit ratio", () => {
  assert.equal(lookup("1").hits, 1);
  assert.equal(lookup("1000").hits, 1);
  assert.equal(lookup("10000").hits, 0, "a cycle larger than an LRU cache never hits");
  const real = lookup("log");
  assert.ok(real.hits > 0.6 && real.hits < 0.68, String(real.hits));
  assert.ok(real.mean > 10 * lookup("1").mean);
});

test("benchmarks: waiting for replies hides any freeze from the p99", () => {
  for (const f of FREEZES) {
    const waits = loadTest("reply", f), sends = loadTest("schedule", f);
    assert.equal(sends.length, PLANNED);
    assert.equal(percentile(waits, 0.99), 5);
    assert.equal(waits.length, PLANNED - f / 10);
    assert.equal(waits.filter((s) => s.ms > 50).length, f ? 1 : 0);
  }
  assert.equal(percentile(loadTest("schedule", 2000), 0.99), 1805);
  assert.equal(percentile(loadTest("schedule", 0), 0.99), 5);
  assert.equal(percentile(loadTest("reply", 2000), 1), percentile(loadTest("schedule", 2000), 1), "both record the same worst case");
});

test("benchmarks: the guided run fixes all three", () => {
  let s = run(init(), { type: "guess", value: "1800" }, { type: "run" }, { type: "guess", value: "5" });
  assert.equal(s.guess, "1800", "the prediction is locked");
  assert.equal(BENCHES.filter((b) => honest(s, b)).length, 0);
  assert.ok(BENCHES.every((b) => report(s, b).said < report(s, b).real), "all three flatter the system");
  s = run(s, { type: "send", value: "schedule" }, { type: "keys", value: "10000" }, { type: "used", value: true });
  assert.ok(report(s, "lookup").said > report(s, "lookup").real, "the wrong keys can also look too slow");
  s = run(s, { type: "keys", value: "log" }, { type: "bench", value: "price" }, { type: "rules", value: 1200 });
  assert.ok(BENCHES.every((b) => honest(s, b)));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
