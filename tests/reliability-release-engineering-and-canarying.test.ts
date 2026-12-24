import { test } from "node:test";
import assert from "node:assert/strict";
import { FAULTS, challengeDone, faultOf, init, outcome, step, stopAt, type Action, type FaultId, type Plan, type State } from "../src/playgrounds/reliability-release-engineering-and-canarying/model.ts";

const see = (size: number, minutes: number, fault: FaultId, p: Partial<Plan> = {}) => outcome({ size, minutes, traffic: 3000, gate: "compare", ...p }, faultOf(fault));
const near = (a: number, b: number, d: number) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("canary: the stop limit follows the Poisson tail", () => {
  assert.equal(stopAt(150, "compare"), 3); // expects 0.15; P(X >= 2) = 1.0%, P(X >= 3) = 0.05%
  assert.equal(stopAt(150, "fixed"), 2);
  assert.equal(stopAt(9000, "fixed"), 91);
});

test("canary: 1% for 5 minutes sees the obvious fault and misses the rare one", () => {
  assert.equal(see(1, 5, "rare").requests, 150);
  near(see(1, 5, "rare").caught, 0.011, 0.002);
  assert.ok(see(1, 5, "obvious").caught > 0.99);
});

test("canary: more traffic or more time both catch the rare fault", () => {
  assert.ok(see(10, 60, "rare").caught > 0.99);
  assert.ok(see(1, 1440, "rare").caught > 0.99);
  assert.ok(see(10, 60, "tiny").caught < 0.2, "a smaller fault still gets through");
});

test("canary: catching the rare fault costs a similar number of failures at any size", () => {
  for (const [size, minutes] of [[1, 1440], [5, 240], [10, 60], [25, 60], [50, 30]]) near(see(size, minutes, "rare").total, 22, 7);
});

test("canary: a leak needs time, and then a larger canary only costs more", () => {
  assert.ok(see(50, 30, "leak").caught < 0.01);
  assert.ok(see(1, 60, "leak").caught > 0.99);
  near(see(1, 60, "leak").total, 23, 2);
  assert.ok(see(50, 60, "leak").total > 1000);
});

test("canary: a fixed 1% limit never sees a fault of 0.2%", () => {
  assert.ok(see(50, 1440, "rare", { gate: "fixed" }).caught < 0.01);
  assert.ok(see(50, 1440, "obvious", { gate: "fixed" }).caught > 0.99);
});

test("canary: a good release is rarely stopped, and a missed fault costs the full rollout", () => {
  const good = outcome({ size: 10, minutes: 240, traffic: 3000, gate: "compare" }, null);
  assert.ok(good.caught < 0.005 && good.total === 0);
  for (const f of FAULTS) { const o = outcome({ size: 1, minutes: 5, traffic: 3000, gate: "compare" }, f); assert.ok(o.total <= o.noCanary + o.onCanary + 1e-9); }
  assert.equal(see(1, 5, "rare").noCanary, 720);
});

test("canary: the guided scenarios complete the challenges, and reset clears them", () => {
  let s = play(init(), { type: "predict", value: "90" }, { type: "start" });
  assert.equal(play(s, { type: "predict", value: "1" }).prediction, "90");
  s = play(s, { type: "plan", patch: { size: 10, minutes: 60 } });
  assert.ok(challengeDone(s, "hour") && !challengeDone(s, "leak"));
  s = play(s, { type: "plan", patch: { size: 1 } });
  assert.ok(challengeDone(s, "leak"));
  s = play(s, { type: "plan", patch: { size: 50, minutes: 1440, gate: "fixed" } });
  assert.ok(challengeDone(s, "blind"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
