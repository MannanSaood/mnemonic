import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AT_RISK, BUDGET, GOAL, PIECE, PREDICT_ANSWER, canAdd, canSplit, hint, init, minutesPerTest, optimum, pieces, predictRevealed, riskiestFirst, ship, spent, spreadEvenly, step,
  type Action, type Plan, type State,
} from "../src/playgrounds/testing-what-to-test/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const good: Plan = { split: true, tests: { decide: 8, job: 1, prorate: 8, total: 6, retry: 4, change: 1 } };

test("what to test: splitting moves risk around without removing any", () => {
  const sum = (split: boolean) => pieces(split).reduce((n, p) => n + p.losses.reduce((a, b) => a + b, 0), 0);
  assert.equal(sum(true), sum(false));
  assert.equal(sum(false), AT_RISK);
  for (const p of pieces(false).concat(pieces(true))) assert.deepEqual(p.losses, [...p.losses].sort((a, b) => b - a));
});

test("what to test: a collaborator adds 20 minutes to every test", () => {
  assert.equal(minutesPerTest(PIECE.renew), 110);
  assert.equal(minutesPerTest(PIECE.change), 90);
  assert.equal(minutesPerTest(PIECE.decide), 10);
});

test("what to test: scenario 1, spreading evenly and testing the riskiest as it is both lose a lot", () => {
  const even = ship(spreadEvenly()), risk = ship(riskiestFirst());
  assert.equal(even.lost, 28600);
  assert.equal(even.tests, 16);
  assert.equal(risk.lost, 30660);
  assert.ok(even.minutes <= BUDGET && risk.minutes <= BUDGET);
  assert.match(hint(even), /five collaborators/);
});

test("what to test: scenario 2, split first and the same hours lose under the goal", () => {
  const o = ship(good);
  assert.equal(o.minutes, 580);
  assert.equal(o.lost, 3460);
  assert.ok(o.lost < GOAL);
});

test("what to test: scenario 3, without the split the goal is out of reach", () => {
  assert.equal(optimum(false).lost, 14860);
  assert.equal(optimum(true).lost, 3410);
});

test("what to test: scenario 4, trivial tests save 60 dollars together", () => {
  const with3 = ship({ split: false, tests: { row: 1, name: 1, label: 1 } });
  assert.equal(AT_RISK - with3.lost, 60);
  assert.equal(ship({ split: false, tests: { prorate: 3 } }).lost, AT_RISK - 12000);
});

test("what to test: the prediction shows after a plan with and one without the split", () => {
  let s = play(init(), { type: "predict", value: "asis" }, { type: "preset", plan: riskiestFirst() }, { type: "ship" });
  assert.equal(predictRevealed(s), false);
  s = play(s, { type: "preset", plan: good }, { type: "ship" });
  assert.ok(predictRevealed(s));
  assert.equal(PREDICT_ANSWER, "split");
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test("what to test: the budget is a hard limit and splitting drops the old tests", () => {
  let s = init();
  for (let i = 0; i < 9; i++) s = step(s, { type: "add", piece: "renew", by: 1 });
  assert.equal(s.plan.tests.renew, 5);
  assert.equal(canAdd(s.plan, PIECE.renew), false);
  assert.ok(canSplit(s.plan));
  s = step(s, { type: "split", on: true });
  assert.equal(s.plan.tests.renew, undefined);
  assert.equal(spent(s.plan), 120);
  assert.equal(step(s, { type: "add", piece: "renew", by: 1 }), s);
  assert.equal(spent(step(s, { type: "split", on: false }).plan), 0);
  assert.equal(canSplit({ split: false, tests: { change: 2, webhook: 2, prorate: 8, total: 6 } }), false);
});
