import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  BANKS, DAYS, average, batches, chanceOver, dayChances, enoughFor, init, mean, simulate, step, type Action, type Grouping, type State,
} from "../src/playgrounds/math-for-cs-random-variables-and-expectation/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const ALL: Grouping[] = ["single", "tens", "file"], P = init().chances;

t("expectation: grouping keeps every payout and the average", () => {
  for (const g of ALL) {
    const list = batches(P, g), chances = dayChances(list);
    assert.equal(list.reduce((n, b) => n + b.payouts, 0), 200);
    near(chances.reduce((a, b) => a + b, 0), 1, 1e-9);
    near(chances.reduce((sum, c, k) => sum + c * k, 0), 5.5, 1e-9);
  }
  near(average(P), 5.5, 1e-9);
});

t("expectation: the numbers the lesson quotes", () => {
  const over = (g: Grouping, c: number) => chanceOver(batches(P, g), c);
  near(over("single", 6), 0.309, 0.001);
  near(over("single", 8), 0.095, 0.001);
  near(over("file", 8), 0.2476, 1e-6);
  near(over("file", 149), 0.01, 1e-9);
  near(dayChances(batches(P, "file"))[0], 0.7524, 1e-9);
  assert.equal(enoughFor(batches(P, "single"), 0.005), 12);
  assert.equal(enoughFor(batches(P, "tens"), 0.005), 30);
  assert.equal(enoughFor(batches(P, "file"), 0.005), 150);
  // at most one day in k can reach k times the average, and the file plan stays inside that limit
  for (const k of [2, 5, 10, 20]) for (const g of ALL) assert.ok(over(g, Math.ceil(5.5 * k) - 1) <= 1 / k + 1e-12);
});

t("expectation: the simulation agrees with the exact chances", () => {
  for (const g of ALL) {
    const days = simulate(batches(P, g), 40_000, 7), exact = chanceOver(batches(P, g), 8);
    near(mean(days), 5.5, 0.4);
    near(days.filter((d) => d > 8).length / days.length, exact, 0.01);
  }
});

t("expectation: the guided path", () => {
  let s = play(init(), { type: "predict", value: "up" }, { type: "year" });
  assert.ok(!s.revealed);
  const single = s.years.single!;
  assert.equal(single.length, DAYS);
  assert.ok(Math.max(...single) < 20);
  s = play(s, { type: "group", value: "file" }, { type: "year" });
  assert.ok(s.revealed && s.done.same && !s.done.cover);
  assert.ok(Math.max(...s.years.file!) >= 150);
  assert.equal(play(s, { type: "predict", value: "same" }).prediction, "up", "the answer is locked");
  s = play(s, { type: "long" });
  for (const g of ALL) near(s.long![g], 5.5, 0.6);
  s = play(s, { type: "capacity", value: 149 });
  assert.ok(!s.done.cover);
  s = play(s, { type: "capacity", value: 150 });
  assert.ok(s.done.cover);
  s = play(s, { type: "chance", bank: 0, by: 1 });
  assert.deepEqual(s.years, {});
  near(average(s.chances), 7, 1e-9);
  assert.equal(play(s, { type: "chance", bank: 2, by: 1 }), s, "20% is the top");
  assert.deepEqual(play(s, { type: "reset" }), init());
  assert.equal(BANKS.length, 3);
});
