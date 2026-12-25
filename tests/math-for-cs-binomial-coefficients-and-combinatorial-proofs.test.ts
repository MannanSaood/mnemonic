import { test } from "node:test";
import assert from "node:assert/strict";
import { chance, choose, init, lost, row, step, storage } from "../src/playgrounds/math-for-cs-binomial-coefficients-and-combinatorial-proofs/model.ts";

test("binomial: each number is the sum of the two above it, and a row sums to 2^n", () => {
  for (let n = 1; n <= 20; n++) {
    for (let k = 0; k <= n; k++) assert.equal(choose(n, k), choose(n - 1, k) + choose(n - 1, k - 1));
    assert.equal(row(n).reduce((a, b) => a + b), 2 ** n);
  }
  assert.equal(choose(40, 20), 137846528820);
});

test("binomial: counting by hand gives the same groups", () => {
  const groups = new Array(7).fill(0);
  for (let c = 0; c < 64; c++) groups[c.toString(2).replaceAll("0", "").length]++;
  assert.deepEqual(groups, row(6));
});

test("binomial: twice the disks with twice the spares is far safer at the same price", () => {
  const small = { pieces: 6, spare: 2, p: 0.01 }, large = { pieces: 12, spare: 4, p: 0.01 };
  assert.equal(storage(small), storage(large));
  assert.ok(lost(small) / lost(large) > 200);
  assert.equal(step(init(), { type: "set", value: { pieces: 12, spare: 4 } }).revealed, true);
});

test("binomial: all chances add up to 1, and the spare stays below the pieces", () => {
  const c = { pieces: 40, spare: 4, p: 0.05 };
  assert.ok(Math.abs(Array.from({ length: 41 }, (_, k) => chance(c, k)).reduce((a, b) => a + b) - 1) < 1e-9);
  assert.equal(step(step(init(), { type: "set", value: { pieces: 12, spare: 8 } }), { type: "set", value: { pieces: 4 } }).config.spare, 3);
});
