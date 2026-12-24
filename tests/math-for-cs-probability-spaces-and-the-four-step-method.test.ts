import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  BUILDS, EVENTS, chance, falseRed, inEvent, init, markedSum, marksRight, outcomes, simulate, step,
  type Action, type State,
} from "../src/playgrounds/math-for-cs-probability-spaces-and-the-four-step-method/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

t("probability: outcomes add up to 1 and the three events split them", () => {
  for (const p of [0.05, 0.3, 0.95]) for (const attempts of [1, 2, 3, 4]) for (const sticky of [false, true]) {
    const o = outcomes({ p, attempts, sticky });
    assert.equal(o.length, attempts + 1);
    near(o.reduce((x, y) => x + y.p, 0), 1);
    for (const { id } of o) assert.equal(EVENTS.filter((e) => inEvent(e.id, id)).length, 1);
    near(chance({ p, attempts, sticky }, "clean"), 1 - p);
  }
});

t("probability: the numbers the lesson quotes", () => {
  const base = { p: 0.3, attempts: 3, sticky: false };
  near(chance(base, "red"), 0.027);
  near(chance(base, "hidden"), 0.273);
  near(chance({ ...base, sticky: true }, "red"), 0.192);
  near(chance({ ...base, sticky: true }, "hidden"), 0.108);
  near(falseRed(200, 1), 1 - 0.995 ** 200);
  near(falseRed(200, 1), 0.633, 0.0005);
  near(falseRed(200, 2), 0.00499, 0.00001);
  near(falseRed(200, 3), 0.000025, 1e-7);
  near(1 - 0.7 ** 3, 0.657);
});

t("probability: simulated builds agree with the sums", () => {
  for (const sticky of [false, true]) {
    const s = { p: 0.3, attempts: 3, sticky, seed: 7 };
    const [count] = simulate(s);
    assert.equal(Object.values(count).reduce((a, b) => a + b, 0), BUILDS);
    for (const o of outcomes(s)) assert.ok(Math.abs(count[o.id] / BUILDS - o.p) < 0.02, `${o.id}: ${count[o.id]} vs ${o.p}`);
  }
});

t("probability: the guided path", () => {
  let s = play(init(), { type: "predict", value: "3" });
  assert.equal(step(s, { type: "sum" }), s, "nothing marked yet");
  s = play(s, { type: "mark", id: "FFP" }, { type: "sum" });
  assert.ok(!marksRight(s) && !s.revealed);
  s = play(s, { type: "mark", id: "FFP" }, { type: "mark", id: "FFF" }, { type: "sum" }, { type: "simulate" });
  assert.ok(s.revealed && s.done.red);
  near(markedSum(s), 0.027);
  assert.ok(Math.abs(s.sim!.FFF - 270) < 80, `${s.sim!.FFF}`);
  s = play(s, { type: "event", event: "hidden" }, { type: "mark", id: "FP" }, { type: "mark", id: "FFP" }, { type: "sum" });
  assert.ok(s.done.hidden);
  s = play(s, { type: "sticky" }, { type: "event", event: "red" }, { type: "mark", id: "FFF" }, { type: "sum" });
  assert.ok(s.done.sticky);
  near(markedSum(s), 0.192);
  assert.ok(!s.done.fewest);
  s = play(s, { type: "attempts", attempts: 1 }, { type: "attempts", attempts: 2 });
  assert.ok(s.done.fewest);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
