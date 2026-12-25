import { test } from "node:test";
import assert from "node:assert/strict";
import { SCRIPTS, SIZE, contrary, count, init, limited, result, step, truth, verdict, type Action, type Rule } from "../src/playgrounds/math-for-cs-infinite-sets-and-undecidability/model.ts";

const RULES: Rule[] = ["text", "loops", "trial"];

test("undecidability: every rule is wrong about at least one script", () => {
  for (const r of RULES) assert.ok(count(r, "missed") + count(r, "alarm") > 0);
  assert.equal(count("loops", "missed"), 0);
  assert.equal(count("text", "alarm"), 1);
});

test("undecidability: the contrary script makes each rule wrong", () => {
  const c = SCRIPTS.find((s) => s.id === "contrary")!;
  for (const r of RULES) assert.notEqual(result(r, c), "right");
  assert.equal(verdict("loops", c), "reject");
  assert.equal(truth("loops", c), "ends");
});

test("undecidability: a limit gives an answer for every script and stops three", () => {
  assert.equal(SCRIPTS.filter((s) => limited(s) === "stopped").length, 3);
});

test("undecidability: the new row differs from every row, also after it was added", () => {
  let s = init();
  for (const a of [{ type: "copy", p: 2 }, { type: "flip", p: 0, i: 0 }, { type: "copy", p: 4 }] as Action[]) {
    s = step(s, a);
    const line = contrary(s.grid);
    for (let p = 0; p < SIZE; p++) assert.notEqual(line[p], s.grid[p][p]);
  }
});

test("undecidability: 27 needs 111 steps, and the prediction opens after three rules", () => {
  let n = 27, steps = 0;
  while (n !== 1) { n = n % 2 ? 3 * n + 1 : n / 2; steps++; }
  assert.equal(steps, SCRIPTS.find((s) => s.id === "chain")!.steps);
  assert.equal(RULES.reduce((s, value) => step(s, { type: "rule", value }), init()).revealed, true);
});
