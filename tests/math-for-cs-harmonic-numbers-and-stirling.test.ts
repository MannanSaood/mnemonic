import { test } from "node:test";
import assert from "node:assert/strict";
import { RUNS, allWarm, average, enough, firstHits, harmonic, init, logFactorial, manyRuns, step, stirling } from "../src/playgrounds/math-for-cs-harmonic-numbers-and-stirling/model.ts";

const mean = (xs: number[]) => xs.reduce((a, b) => a + b) / xs.length;

test("harmonic: the runs agree with n times the harmonic number", () => {
  assert.equal(Math.round(average(100)), 519);
  for (const n of [25, 100, 400]) assert.ok(Math.abs(mean(manyRuns(n)) / average(n) - 1) < 0.06, String(n));
});

test("harmonic: the sum lies between ln(n + 1) and 1 + ln n", () => {
  for (const n of [1, 10, 1000]) assert.ok(harmonic(n) >= Math.log(n + 1) && harmonic(n) <= 1 + Math.log(n));
});

test("harmonic: as many requests as pods leave over a third cold", () => {
  const cold = mean(Array.from({ length: 200 }, (_, i) => firstHits(100, i + 1).filter((h) => h > 100).length));
  assert.ok(Math.abs(cold - 36.6) < 1.5, String(cold));
});

test("harmonic: the safe number fails in at most about 1 of 100 runs", () => {
  assert.equal(enough(100, 0.01), 922);
  assert.ok(manyRuns(100).filter((r) => r > 922).length <= RUNS * 0.03);
});

test("harmonic: Stirling is off by less than 1 part in 12n", () => {
  for (const n of [1, 10, 100]) { const e = logFactorial(n) - stirling(n); assert.ok(e > 0 && e < 1 / (12 * n)); }
});

test("harmonic: the answer opens when the last pod is warm", () => {
  const last = allWarm(100, 1);
  assert.equal(step(init(), { type: "send", value: last - 1 }).revealed, false);
  assert.equal(step(init(), { type: "send", value: last }).revealed, true);
});
