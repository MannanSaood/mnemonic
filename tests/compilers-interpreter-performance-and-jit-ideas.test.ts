import { test } from "node:test";
import assert from "node:assert/strict";
import { init, runAll, step, type Action, type State } from "../src/playgrounds/compilers-interpreter-performance-and-jit-ideas/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "run" };

test("interpreter speed: only the version without a check can be wrong", () => {
  for (const size of [10, 200, 1000, 100000] as const) for (const text of ["none", "one", "half"] as const) {
    const r = runAll({ size, text });
    assert.ok(r.general.right && r.guess.right && r.compiled.right);
    assert.equal(r.blind.right, text === "none");
  }
});

test("interpreter speed: one text amount costs a few steps", () => {
  const clean = runAll({ size: 1000, text: "none" }), one = runAll({ size: 1000, text: "one" });
  assert.equal(one.general.cost, 8000);
  assert.equal(clean.guess.cost, 8 + 999 * 4);
  assert.equal(one.guess.failed, 1);
  assert.equal(one.guess.cost, clean.guess.cost + 11);
  assert.ok(one.blind.cost < one.guess.cost);
});

test("interpreter speed: guessing loses when the kinds alternate", () => {
  const r = runAll({ size: 1000, text: "half" });
  assert.ok(r.guess.cost > r.general.cost);
  assert.equal(r.guess.failed, 500);
});

test("interpreter speed: compiling pays only for many runs", () => {
  assert.equal(runAll({ size: 10, text: "none" }).compiled.compiledAt, null);
  const few = runAll({ size: 200, text: "none" }), many = runAll({ size: 100000, text: "none" });
  assert.ok(few.compiled.cost > few.guess.cost);
  assert.ok(many.compiled.cost < 0.55 * many.guess.cost);
});

test("interpreter speed: guided scenarios reach their goals", () => {
  let s = play(init(), { type: "text", text: "one" }, go);
  assert.ok(s.goals.small && s.goals.wrong);
  s = play(s, { type: "text", text: "half" }, go);
  assert.equal(s.goals.slower, true);
  s = play(s, { type: "text", text: "none" }, { type: "size", size: 200 }, go);
  assert.equal(s.goals.early, true);
  s = play(s, { type: "size", size: 100000 }, go);
  assert.equal(s.goals.late, true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
