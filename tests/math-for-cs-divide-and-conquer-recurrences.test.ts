import { test } from "node:test";
import assert from "node:assert/strict";
import { exponent, growth, init, levels, step, total, type Config } from "../src/playgrounds/math-for-cs-divide-and-conquer-recurrences/model.ts";

const c = (cut: number, extra: number, n = 1e9): Config => ({ cut, extra, n });
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) < by, `${a} is not near ${b}`);

test("uneven split: halves read all rows once per level", () => {
  assert.ok(levels(c(50, 0)).every((l) => Math.abs(l.rows - 1e9) < 1));
  near(total(c(50, 0)) / 1e9, 15, 0.01);
  assert.equal(growth(c(50, 0)), "n log n");
});

test("uneven split: 90 to 10 keeps the exponent and about doubles the work", () => {
  near(exponent(c(90, 0)), 1, 1e-6);
  near(total(c(90, 0)) / total(c(50, 0)), 2.1, 0.1);
});

test("uneven split: parts of 60% cost more than ten times as much", () => {
  near(exponent(c(50, 10)), Math.log(2) / Math.log(1 / 0.6), 1e-6);
  near(total(c(50, 10)) / 1e9, 186.7, 0.1);
  const ls = levels(c(50, 10));
  near(ls[1].rows / ls[0].rows, 1.2, 1e-9);
  assert.equal(step(init(), { type: "set", value: { extra: 10 } }).revealed, true);
});

test("uneven split: parts below the whole give a fixed number of passes", () => {
  assert.equal(growth(c(50, -5)), "n");
  assert.ok(total(c(50, -5, 1e10)) / 1e10 < 10);
});

test("uneven split: the exponent predicts what ten times the rows cost", () => {
  near(Math.log10(total(c(50, 10, 1e10)) / total(c(50, 10))), exponent(c(50, 10)), 0.05);
});
