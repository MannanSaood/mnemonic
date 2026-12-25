import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JOBS, WINDOW, bestPick, byTime, byValue, cells, centsOf, columns, init, minutesOf, rounded, stairs, step, summary, tablePick, why,
  type Action, type State,
} from "../src/playgrounds/algorithms-knapsack-and-pseudo-polynomial-time/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
/** Try every set of jobs, as an independent check. */
function brute(times: number[], values: number[], window: number): number {
  let best = 0;
  for (let m = 0; m < 1 << times.length; m++) {
    let t = 0, v = 0;
    times.forEach((time, i) => { if ((m >> i) & 1) { t += time; v += values[i]; } });
    if (t <= window) best = Math.max(best, v);
  }
  return best;
}
const times = JOBS.map((j) => j.minutes), sum = (p: number[], v: number[]) => p.reduce((s, i) => s + v[i], 0);

test("knapsack: both tables find the best value for every window", () => {
  const small = rounded("hundred"), cents = JOBS.map((j) => j.cents);
  for (let w = 0; w <= WINDOW.max; w++) {
    assert.equal(sum(byTime(times, small, w), small), brute(times, small, w));
    assert.equal(sum(byValue(times, small, w), small), brute(times, small, w));
    assert.ok(minutesOf(byValue(times, small, w)) <= w);
    assert.equal(centsOf(bestPick(w)), brute(times, cents, w));
  }
});

test("scenario 1: picking by value per minute leaves money behind in 70 minutes", () => {
  const order = JOBS.map((_, i) => i).sort((a, b) => JOBS[b].cents / JOBS[b].minutes - JOBS[a].cents / JOBS[a].minutes);
  let s = init();
  for (const i of order) if (minutesOf(s.picked) + JOBS[i].minutes <= s.window) s = step(s, { type: "job", i });
  assert.equal(minutesOf(s.picked), 70);
  assert.equal(centsOf(s.picked), 131145);
  s = step(s, { type: "show" });
  assert.deepEqual(bestPick(70).map((i) => JOBS[i].name), ["Rebuild reports", "Send statements"]);
  assert.match(summary(s), /worth \$1,311\.45, and the best one \$1,466\.00.*497 cells/);
});

test("scenario 2: milliseconds multiply the table by time and move no step", () => {
  const s = run(init(), { type: "show" }), ms = step(s, { type: "clock", clock: "ms" });
  assert.equal(columns(s), 71);
  assert.equal(columns(ms), 4200001);
  assert.equal(cells(ms), 29400007);
  assert.ok(ms.revealed && !s.revealed);
  assert.deepEqual(tablePick(ms), tablePick(s));
  assert.match(summary(ms), /from 70 to 4,200,000.*from 497 to 29,400,007 cells/);
  assert.ok(stairs().length < 25);
});

test("scenario 3: the table by value does not see the clock", () => {
  const s = run(init(), { type: "clock", clock: "ms" }, { type: "axis", axis: "value" });
  assert.equal(cells(s), cells(step(s, { type: "clock", clock: "min" })));
  assert.ok(cells(s) < 300);
  assert.match(summary(s), /did not change the choice/);
  const w100 = step(s, { type: "window", minutes: 100 });
  assert.equal(centsOf(bestPick(100)) - centsOf(tablePick(w100)), 7075);
  assert.match(summary(w100), /cost you \$70\.75, 3\.5%/);
});

test("scenario 4: with cents and milliseconds no axis is small", () => {
  const s = run(init(), { type: "clock", clock: "ms" }, { type: "axis", axis: "value" }, { type: "money", money: "cent" });
  assert.equal(columns(s), JOBS.reduce((a, j) => a + j.cents, 0) + 1);
  assert.ok(cells(s) > 2e6);
  assert.match(summary(s), /Both numbers are large/);
  assert.match(why(s), /exact/);
});

test("knapsack: rounding never loses more than one unit per job", () => {
  for (let w = WINDOW.min; w <= WINDOW.max; w += WINDOW.step) {
    const s = run(init(), { type: "window", minutes: w }, { type: "axis", axis: "value" });
    assert.ok(centsOf(bestPick(w)) - centsOf(tablePick(s)) < JOBS.length * 10000);
  }
});

test("knapsack: controls behave", () => {
  const s = run(init(), { type: "job", i: 2 }, { type: "job", i: 0 }, { type: "job", i: 1 });
  assert.deepEqual(s.picked, [0, 1, 2]);
  assert.match(summary(step(s, { type: "show" })), /30 minutes too long/);
  assert.equal(step(s, { type: "window", minutes: 999 }).window, WINDOW.max);
  assert.equal(step(s, { type: "job", i: 99 }), s);
  assert.equal(summary(init()), "");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
