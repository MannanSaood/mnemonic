import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, BATCHES, breakEven, cWins, cost, init, isRun, revealed, step, verdict, type Action, type State } from "../src/playgrounds/go-internals-cgo-and-unsafe/model.ts";

const T = "go-internals-cgo-and-unsafe: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "one record per call: Go wins although C is three times as fast", () => {
  const k = cost({ check: "sum", batch: 1 });
  assert.equal(k.total, 45e6);
  assert.equal(k.cross, 40e6);
  assert.equal(k.go, 15e6);
  assert.equal(ANSWER, "go");
});
test(T + "five records per call is the smallest winning batch, at 14 ns each", () => {
  assert.equal(breakEven("sum"), 5);
  assert.equal(cost({ check: "sum", batch: 5 }).each, 14);
});
test(T + "heavy work wins without batching", () => {
  assert.equal(breakEven("heavy"), 1);
  assert.match(verdict({ check: "heavy", batch: 1 }).text, /without batching/);
});
test(T + "larger batches never cost more", () => {
  for (const check of ["sum", "heavy"] as const)
    BATCHES.slice(2).forEach((b, i) => assert.ok(cost({ check, batch: b }).total < cost({ check, batch: BATCHES[i + 1] }).total));
});
test(T + "the guided run reveals the answer, and the guess is then fixed", () => {
  const s = play(init(), { type: "guess", guess: "c" }, { type: "run" });
  assert.ok(revealed(s) && isRun(s));
  assert.equal(step(s, { type: "guess", guess: "go" }).guess, "c");
  assert.equal(play(s, { type: "run" }).tried.length, 1);
  assert.ok(!isRun(step(s, { type: "batch", batch: 100 })));
  assert.ok(cWins({ check: "sum", batch: 100 }));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
