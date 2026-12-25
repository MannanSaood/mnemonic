import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  SIZES, crossover, init, judge, nanos, run, step, steps, winner, type Action, type State,
} from "../src/playgrounds/math-for-cs-asymptotic-notation-in-depth/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (n: (typeof SIZES)[number]): Action => ({ type: "size", value: SIZES.indexOf(n) });

t("asymptotics: the step counts match the real loop", () => {
  for (const n of [1, 10, 50, 500]) {
    assert.equal(run(Array.from({ length: n }, (_, i) => `evt_${i}`)).comparisons, steps("loop", n, "distinct"));
    assert.equal(run(Array.from({ length: n }, () => "evt_1")).comparisons, steps("loop", n, "same"));
  }
  assert.deepEqual(run(["a", "b", "a"]).kept, ["a", "b"]);
});

t("asymptotics: the numbers the lesson quotes", () => {
  assert.equal(steps("loop", 50, "distinct"), 1_225);
  assert.equal(steps("loop", 500, "distinct"), 124_750);
  assert.equal(nanos("loop", 50, "distinct", 0.5), 12_250);
  assert.equal(nanos("redis", 50, "distinct", 0.5), 25e6);
  assert.equal(nanos("loop", 500, "distinct", 0.5), 1_247_500);
  assert.equal(nanos("redis", 500, "distinct", 0.5), 250e6);
  assert.equal(nanos("set", 500, "distinct", 0.5), 50_000);
  assert.equal(crossover(0.5), 100_001);
  assert.equal(crossover(0.1), 20_001);
  assert.equal(crossover(2), 400_001);
  assert.equal(nanos("loop", 21, "distinct", 0.5), nanos("set", 21, "distinct", 0.5));
  assert.equal(Math.round(nanos("loop", 1_000_000, "distinct", 0.5) / 60e9), 83);
  assert.equal(Math.round(nanos("redis", 1_000_000, "distinct", 0.5) / 60e9), 8);
});

t("asymptotics: the ratio decides each claim", () => {
  assert.deepEqual(["O1", "O2", "O3", "T2"].map((c) => judge(c as "O1", "distinct").holds), [false, true, true, true]);
  assert.deepEqual(["O1", "O2", "O3", "T2"].map((c) => judge(c as "O1", "same").holds), [true, true, true, false]);
  assert.equal(judge("O2", "distinct").trend, "level");
  assert.equal(judge("O2", "same").trend, "falls");
  const r = judge("O2", "distinct").ratios;
  assert.equal(r[0], 0.45);
  assert.ok(Math.abs(r[2] - 0.5) < 1e-4);
  for (const c of ["O1", "O3"] as const) {
    const [a, b, d] = judge(c, "distinct").ratios;
    assert.ok(c === "O1" ? a < b && b < d : a > b && b > d);
  }
});

t("asymptotics: the guided path", () => {
  let s = play(init(), { type: "predict", value: "linear" }, at(500));
  assert.ok(s.revealed);
  assert.equal(winner(s), "loop");
  assert.equal(play(s, { type: "predict", value: "quadratic" }).prediction, "linear");
  s = play(s, at(200_000));
  assert.equal(winner(s), "redis");
  assert.ok(s.done.loses);
  s = play(s, at(50_000));
  assert.equal(winner(s), "loop");
  assert.ok(!s.done.flip);
  s = play(s, { type: "rtt", value: 0.1 });
  assert.equal(winner(s), "redis");
  assert.ok(s.done.flip);
  s = play(s, { type: "claim", value: "O3" });
  assert.ok(s.done.loose);
  s = play(s, { type: "claim", value: "T2" });
  assert.ok(!s.done.theta);
  s = play(s, { type: "batch", value: "same" });
  assert.ok(Object.values(s.done).every(Boolean));
  assert.deepEqual(play(s, { type: "reset" }), init());
});
