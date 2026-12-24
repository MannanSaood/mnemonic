import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  BUDGET, MAX_FLAGS, MIN_FLAGS, choose, enumerate, flagRuns, init, jobs, minutes, pairRuns, settings, step, type Action, type State,
} from "../src/playgrounds/math-for-cs-counting-rules/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);

t("counting: the formulas match a full enumeration", () => {
  for (const axes of [[3, 4, 2], [1, 1, 1], [2, 5, 3]]) for (const flags of [5, 6]) for (const plan of ["off", "every", "pairs"] as const) for (const join of ["times", "plus"] as const) {
    const s = { axes, flags, plan, join }, all = enumerate(s);
    assert.equal(all.length, jobs(s));
    assert.equal(new Set(all).size, all.length, "no job is listed twice");
  }
});

t("counting: the numbers the lesson quotes", () => {
  const s = init();
  assert.equal(jobs(s), 24);
  assert.equal(jobs({ ...s, plan: "every" }), 24_576);
  assert.equal(minutes(24_576), 6145);
  assert.equal((6145 / 1440).toFixed(1), "4.3");
  assert.equal(jobs({ ...s, plan: "pairs" }), 144);
  assert.equal(minutes(144), 40);
  assert.equal(jobs({ ...s, plan: "pairs", join: "plus" }), 30);
  assert.equal(minutes(30), 10);
  assert.equal(jobs({ ...s, plan: "pairs", join: "plus", flags: 13 }), 31);
  assert.equal(jobs({ ...s, plan: "every", flags: 13 }), 196_608);
  assert.equal(choose(10, 2), 45);
  assert.equal(choose(10, 3), 120);
  assert.equal(choose(52, 5), 2_598_960);
});

t("counting: every pair of flags takes all four settings", () => {
  for (let n = MIN_FLAGS; n <= MAX_FLAGS; n++) {
    const runs = pairRuns(n);
    assert.equal(runs.length, n <= 10 ? 6 : n <= 15 ? 7 : 8);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) assert.ok(settings(runs, [a, b]).every((x) => x.run >= 0), `${n}: ${a},${b}`);
  }
});

t("counting: with ten flags, every group of three misses at least two of its eight settings", () => {
  const runs = pairRuns(10);
  for (let a = 0; a < 10; a++) for (let b = a + 1; b < 10; b++) for (let c = b + 1; c < 10; c++) assert.ok(settings(runs, [a, b, c]).filter((x) => x.run < 0).length >= 2);
  // the playground claims a miss for any three flags at every size it offers
  for (let n = MIN_FLAGS; n <= MAX_FLAGS; n++) { const r = pairRuns(n); for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) assert.ok(settings(r, [a, b, c]).some((x) => x.run < 0)); }
});

t("counting: the guided path", () => {
  let s = play(init(), { type: "predict", value: "240" });
  assert.ok(!s.revealed);
  s = play(s, { type: "plan", value: "every" });
  assert.ok(s.revealed && s.done.every && !s.done.budget && !s.done.add);
  const before = jobs(s);
  assert.equal(jobs(play(s, { type: "flags", value: 11 })), before * 2);
  s = play(s, { type: "plan", value: "pairs" });
  assert.ok(s.done.budget && minutes(jobs(s)) <= BUDGET);
  s = play(s, { type: "join", value: "plus" });
  assert.ok(s.done.add && !s.done.three);
  s = play(s, { type: "pick", flag: 4 });
  assert.ok(s.done.three);
  assert.deepEqual(s.picks, [0, 1, 4]);
  s = play(s, { type: "pick", flag: 9 });
  assert.deepEqual(s.picks, [9]);
  s = play(s, { type: "flags", value: 5 });
  assert.deepEqual(s.picks, []);
  assert.equal(flagRuns(s), 6);
  assert.equal(play(s, { type: "axis", index: 0, by: -1 }, { type: "axis", index: 0, by: -1 }, { type: "axis", index: 0, by: -1 }).axes[0], 1);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
