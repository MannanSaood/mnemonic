import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASE, DAYS, budgetOf, cadence, init, luckOf, runOf, simulate, simulateMany, step,
  type Action, type State,
} from "../src/playgrounds/error-budgets/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

test("error-budgets: the budget is 1 - SLO of 40,320 minutes per 28 days", () => {
  assert.ok(near(budgetOf(99.9), 40.32));
  assert.ok(near(budgetOf(99.95), 20.16));
  assert.ok(near(budgetOf(99.99), 4.032));
  assert.ok(near(budgetOf(99.5), 201.6));
  assert.equal(budgetOf(100), 0);
});

test("error-budgets: luck is seeded, and drawn per day so the plan never reshuffles it", () => {
  assert.deepEqual(luckOf(9), luckOf(9));
  assert.notDeepEqual(luckOf(9).incident, luckOf(10).incident);
  const s = init();
  const a = simulate(s, s, luckOf(s.seed));
  const b = simulate({ ...s, releases: cadence("weekdays") }, s, luckOf(s.seed));
  assert.deepEqual(a.spends.filter((x) => x.kind === "incident"), b.spends.filter((x) => x.kind === "incident"));
});

test("error-budgets: the lesson's run at 99.9% freezes for a week and ships 14 of 16", () => {
  const s = init();
  const r = runOf(s);
  assert.equal(s.releases.length, 16);
  assert.deepEqual(r.badDeploys, [4, 25]);
  assert.equal(r.firstFreeze, 26);
  assert.equal(r.frozenDays, 7);
  assert.deepEqual(r.frozen, [30, 32]);
  assert.equal(r.shipped.length, 14);
  assert.ok(r.lowest < 0, "the incident on day 27 lands on an already empty budget");
  // the freeze lifts on day 33, the morning after day 4's bad deploy leaves the 28-day window
  assert.equal(r.frozenDay[32], true);
  assert.equal(r.frozenDay[33], false);
  // every single event here is over 20% of the budget, so each needs a postmortem
  assert.ok(r.spends.every((x) => x.postmortem));
});

test("error-budgets: scenario 1, 99.99% freezes most of the eight weeks with the same luck", () => {
  const s = run(init(), { type: "predict", value: "most" }, { type: "slo", slo: 99.99 });
  assert.ok(s.triedTight, "the prediction is revealed");
  const r = runOf(s);
  assert.equal(r.frozenDays, 51);
  assert.equal(r.shipped.length, 2);
  const m99 = simulateMany(s, { ...s, slo: 99.9 }), m9999 = simulateMany(s, s);
  assert.ok(m99.avgShipped > 15 && m9999.avgShipped < 5, `${m99.avgShipped} vs ${m9999.avgShipped}`);
  assert.equal(m9999.missed, 100);
});

test("error-budgets: scenario 2, a calendar window forgets on day 29 and lifts the freeze early", () => {
  const rolling = runOf(init());
  const cal = runOf(run(init(), { type: "window", window: "calendar" }));
  assert.equal(cal.frozenDays, 3);
  assert.equal(cal.frozenDay[29], false);
  assert.equal(cal.shipped.length, 16);
  assert.ok(rolling.frozenDays > cal.frozenDays);
  assert.ok(cal.daysOut < rolling.daysOut, "the calendar number looks better than what users had");
});

test("error-budgets: scenario 3, with risky deploys a reserve keeps the SLO far more often than no policy", () => {
  const s = run(init(), { type: "risk", risk: 25 });
  const none = simulateMany(s, { ...s, policy: "none" });
  const zero = simulateMany(s, { ...s, policy: "zero" });
  const reserve = simulateMany(s, { ...s, policy: "reserve" });
  assert.equal(none.avgShipped, 16);
  assert.ok(none.missed >= 60, `none missed ${none.missed}`);
  assert.ok(reserve.missed <= 40, `reserve missed ${reserve.missed}`);
  assert.ok(none.avgDaysOut > zero.avgDaysOut && zero.avgDaysOut > reserve.avgDaysOut);
  assert.ok(reserve.avgShipped < zero.avgShipped, "the reserve costs releases");
});

test("error-budgets: scenario 4, 100% has no budget, so nothing ships and the SLO is still missed", () => {
  const r = runOf(run(init(), { type: "slo", slo: 100 }));
  assert.equal(r.shipped.length, 0);
  assert.equal(r.frozenDays, DAYS);
  assert.equal(r.daysOut, DAYS);
  assert.ok(BASE > 0, "background errors alone overspend a zero budget");
});

test("error-budgets: with no events at all, 99.9% is barely touched", () => {
  const s = { ...init(), releases: [], migration: null };
  const quiet = { incident: Array(DAYS + 1).fill(0), relRoll: Array(DAYS + 1).fill(1), relSize: Array(DAYS + 1).fill(0) };
  const r = simulate(s, s, quiet);
  assert.ok(r.lowest > 0.9 && r.frozenDays === 0);
});

test("error-budgets: planning actions toggle releases and move the migration", () => {
  let s = run(init(), { type: "day", day: 3 });
  assert.ok(s.releases.includes(3));
  s = run(s, { type: "day", day: 3 });
  assert.ok(!s.releases.includes(3));
  s = run(s, { type: "tool", tool: "migration" }, { type: "day", day: 40 });
  assert.equal(s.migration, 40);
  s = run(s, { type: "day", day: 40 });
  assert.equal(s.migration, null);
  s = run(s, { type: "cadence", cadence: "weekly" });
  assert.equal(s.releases.length, 8);
  s = run(s, { type: "luck", seed: 0 });
  assert.equal(s.seed, 1);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
