import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX, RUNS, generator, init, isFair, kept, simulate, step, summary, verdict, type State } from "../src/playgrounds/algorithms-randomized-algorithms/model.ts";

test("the chances add up to 1", () => {
  for (const o of [[1, 2, 2, 2], [1, 2, 3, 4], [1, 9, 1, 5, 3]]) assert.ok(Math.abs(kept(o).reduce((a, b) => a + b, 0) - 1) < 1e-12);
});
test("scenario 1: a coin flip for each error favours the last one", () => {
  const s = step(init(), { type: "show" });
  assert.deepEqual(kept(s.oneIn), [0.125, 0.125, 0.25, 0.5]);
  assert.match(verdict(s), /Error 4 is shown 4\.0 times as often as error 1/);
});
test("scenario 2: 1 in i is fair, and no other setting is", () => {
  let fair = 0;
  for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) for (let c = 1; c <= 9; c++) if (isFair([1, a, b, c])) { fair++; assert.deepEqual([a, b, c], [2, 3, 4]); }
  assert.equal(fair, 1);
  let s: State = step(init(), { type: "chance", i: 2, by: 1 });
  s = step(step(s, { type: "chance", i: 3, by: 1 }), { type: "chance", i: 3, by: 1 });
  assert.match(summary(s), /1 in 1, 1 in 2, 1 in 3, 1 in 4/);
  s = step(s, { type: "more" });
  assert.match(summary(s), /first 4 are still fair/);
  for (let k = 0; k < 3; k++) s = step(s, { type: "chance", i: 4, by: 1 });
  assert.ok(isFair(s.oneIn));
});
test("scenario 3: many runs come close to the exact chances", () => {
  const o = Array.from({ length: MAX }, (_, i) => i + 1), c = simulate(o, 100000, generator(7));
  for (const n of c) assert.ok(Math.abs(n / 100000 - 1 / MAX) < 0.005);
  const s = step(init(), { type: "run", seed: 1 });
  assert.equal(s.runs!.reduce((a, b) => a + b, 0), RUNS);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
