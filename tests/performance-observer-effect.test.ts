import { test } from "node:test";
import assert from "node:assert/strict";
import { Q_IDS, T_IDS, answers, cost, fits, good, init, money, revealed, seems, solved, step } from "../src/playgrounds/performance-observer-effect/model.ts";

test("observer effect: a line for each lookup takes four CPUs, and the lookup looks eleven times slower", () => {
  assert.equal(cost("cache", "line"), 4);
  assert.equal(money(4), "4 CPUs");
  assert.equal(seems("cache", "line"), 22);
});

test("observer effect: the same tool is cheap for a rare event", () => {
  assert.equal(money(cost("disk", "line")), "0.4 % of a CPU");
  assert.ok(good("disk", "line"));
});

test("observer effect: sampling brings the histogram into the budget", () => {
  assert.ok(answers("cache", "hist") && !fits("cache", "hist"));
  assert.ok(good("cache", "sampled"));
});

test("observer effect: a profiler costs the same whatever happens", () => {
  assert.equal(cost("cache", "profile"), cost("disk", "profile"));
  assert.ok(good("cpu", "profile") && !answers("cache", "profile"));
});

test("observer effect: each question has exactly one good tool, and every miss is explained", async () => {
  const { TOOLS } = await import("../src/playgrounds/performance-observer-effect/model.ts");
  for (const q of Q_IDS) {
    assert.equal(T_IDS.filter((t) => good(q, t)).length, 1);
    for (const t of T_IDS) assert.equal(answers(q, t), TOOLS[t].lacks[q] === undefined);
  }
});

test("observer effect: playing the scenarios", () => {
  let s = step(init(), { type: "guess", value: "four" });
  assert.ok(!revealed(s));
  for (const [q, t] of [["cache", "sampled"], ["disk", "line"], ["cpu", "profile"]] as const) s = step(step(s, { type: "question", value: q }), { type: "pick", value: t });
  assert.equal(solved(s), 3);
});
