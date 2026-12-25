import { test } from "node:test";
import assert from "node:assert/strict";
import { COMPILER, WANT, init, runAll, step, verdict, type Action, type Moves, type Place, type State } from "../src/playgrounds/compilers-global-and-loop-optimisation/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce<State>(step, s);
const M = (o: Partial<Moves>): Moves => ({ amount: "loop", cents: "loop", extra: "loop", share: "loop", ...o });
const v = (m: Moves, after: boolean) => runAll(m, after).map(verdict);

test("loop: unchanged, all three batches are right", () => {
  assert.deepEqual(WANT.map((o) => o.work), [59000, 34000, 0]);
  assert.deepEqual(v(M({}), false), ["right", "right", "right"]);
});
test("loop: a step that cannot fail may move even in front of the test", () => {
  assert.deepEqual(v(M({ cents: "front" }), false), ["right", "right", "right"]);
});
test("loop: a division without a guard is fine behind the first test only", () => {
  assert.deepEqual(v(M({ extra: "front" }), false), ["right", "right", "crash"]);
  assert.deepEqual(v(M({ extra: "front" }), true), ["right", "right", "right"]);
});
test("loop: a guarded division crashes without its if, and is fine with it", () => {
  for (const after of [false, true]) {
    assert.equal(v(M({ cents: "front", share: "front" }), after)[1], "crash");
    assert.deepEqual(v(M({ cents: "front", share: "if" }), after), ["right", "right", "right"]);
  }
});
test("loop: a step that changes every turn gives wrong amounts", () => {
  assert.deepEqual(v(M({ amount: "front" }), true), ["wrong", "wrong", "right"]);
});
test("loop: the compiler's choice is right and the cheapest that is", () => {
  assert.deepEqual(v(COMPILER.moves, COMPILER.afterTest), ["right", "right", "right"]);
  let best = Infinity;
  const two: Place[] = ["loop", "front"];
  for (const amount of two) for (const cents of two) for (const extra of two) for (const share of ["loop", "front", "if"] as Place[]) for (const t of [true, false]) {
    if (share !== "loop" && cents === "loop") continue;
    const m = { amount, cents, extra, share };
    if (v(m, t).every((x) => x === "right")) best = Math.min(best, runAll(m, t)[0].work);
  }
  assert.equal(best, 6053);
  assert.equal(runAll(COMPILER.moves, true)[0].work, best);
});
test("loop: guided scenarios reach their goals", () => {
  let s = go(init(), { type: "move", id: "share", to: "front" }, { type: "run" });
  assert.equal(s.moves.cents, "front");
  assert.equal(s.goals.guard, true);
  s = go(s, { type: "move", id: "share", to: "loop" }, { type: "move", id: "extra", to: "front" }, { type: "run" });
  assert.equal(s.goals.empty, true);
  s = go(s, { type: "test" }, { type: "run" });
  assert.equal(s.best, 31028);
  s = go(s, { type: "move", id: "amount", to: "front" }, { type: "run" });
  assert.equal(s.goals.wrong, true);
  s = go(s, { type: "move", id: "amount", to: "loop" }, { type: "move", id: "share", to: "if" }, { type: "run" });
  assert.equal(s.goals.best, true);
  assert.equal(s.best, 6053);
  assert.equal(s.crashes, 2);
  assert.equal(go(s, { type: "move", id: "cents", to: "loop" }).moves.share, "loop");
});
