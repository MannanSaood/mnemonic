import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUY, DESIGNS, NEED, fit, init, measure, peakOf, peakRange, pointsOf, split, step, truth, usl,
  type Action, type State,
} from "../src/playgrounds/performance-scalability-laws/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const at = (...ns: number[]) => ns.map((n) => ({ n, x: measure("asis", n) }));

test("scalability: 32 nodes serve less than 8, and no size reaches the target", () => {
  near(truth("asis", 8), 5870, 10);
  near(truth("asis", 16), 7080, 10);
  near(truth("asis", 32), 5730, 10);
  assert.ok(BUY.every((n) => truth("asis", n) < NEED));
  near(peakOf(DESIGNS.asis.alpha, DESIGNS.asis.beta)!, 15.65, 0.01);
});

test("scalability: the fit recovers exact parameters, including the case without a peak", () => {
  const f = fit([1, 3, 9, 20].map((n) => ({ n, x: usl(n, 700, 0.05, 0.002) })))!;
  near(f.lambda, 700, 1e-6); near(f.alpha, 0.05, 1e-9); near(f.beta, 0.002, 1e-9);
  assert.equal(fit([1, 4, 16].map((n) => ({ n, x: usl(n, 700, 0.05, 0) })))!.peak, null);
  assert.equal(fit(at(1, 8)), null, "two sizes are not enough");
});

test("scalability: 1, 2, 4 miss the peak; adding 8 finds it", () => {
  const small = fit(at(1, 2, 4))!;
  assert.equal(small.peak, null);
  assert.ok(usl(32, small.lambda, small.alpha, small.beta) > 15000);
  const more = fit(at(1, 2, 4, 8))!;
  assert.equal(Math.round(more.peak!), 15);
  near(usl(32, more.lambda, more.alpha, more.beta), truth("asis", 32), 250);
});

test("scalability: tests nearer the bend narrow the forecast", () => {
  const a = peakRange(at(1, 4, 8))!, b = peakRange(at(1, 4, 8, 16))!;
  assert.ok(b.high! - b.low < a.high! - a.low);
  assert.ok(b.low <= 15.65 && 15.65 <= b.high!);
});

test("scalability: a faster turn barely moves the peak; not telling peers removes it", () => {
  assert.equal(Math.round(peakOf(DESIGNS.quick.alpha, DESIGNS.quick.beta)!), 16);
  assert.ok(truth("quick", 32) < truth("quick", 8));
  assert.equal(peakOf(DESIGNS.silent.alpha, 0), null);
  near(truth("silent", 32), 19750, 10);
  near(truth("lease", 32), 30130, 10);
  near(split("asis", 32).agree, 0.71, 0.005);
  near(split("asis", 8).agree, 0.16, 0.005);
});

test("scalability: the guided scenario", () => {
  let s = run(init(), { type: "guess", value: "23000" }, { type: "test", n: 1 }, { type: "test", n: 4 });
  assert.deepEqual(s.tested, [1, 4, 8]);
  assert.equal(Math.round(fit(pointsOf(s))!.peak!), 15);
  s = run(s, { type: "buy", n: 32 }, { type: "guess", value: "5700" });
  assert.equal(s.guess, "23000", "the prediction is locked after buying");
  s = run(s, { type: "design", value: "lease" }, { type: "buy", n: 16 });
  assert.equal(s.bought.length, 2);
  assert.ok(truth("lease", 16) > NEED);
  assert.deepEqual(run(s, { type: "reset" }), init());
  assert.deepEqual(run(init(), { type: "test", n: 8 }).tested, [8], "one test always stays");
});
