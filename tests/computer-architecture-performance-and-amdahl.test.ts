import { test } from "node:test";
import assert from "node:assert/strict";
import { START, improved, init, limit, speedup, step, sum, type Action, type State } from "../src/playgrounds/computer-architecture-performance-and-amdahl/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const total = (s: State) => sum(improved(s.times, s.factors));

test("breakdown: a small step brings little", () => {
  const s = play(init(), { type: "factor", step: "price", factor: 10 });
  assert.equal(total(s), 191);
  assert.ok(s.goals.small && !s.goals.one);
  assert.equal(limit(START, "price"), 190);
});

test("breakdown: the tax call three times faster reaches 140 ms", () => {
  const s = play(init(), { type: "factor", step: "tax", factor: 3 });
  assert.equal(total(s), 140);
  assert.equal(s.goals.one, true);
  assert.equal(play(init(), { type: "factor", step: "tax", factor: 2 }).goals.one, false);
});

test("breakdown: the numbers agree with Amdahl's law", () => {
  assert.ok(Math.abs(200 / 140 - speedup(0.45, 3)) < 1e-9);
  const table = [[0.05, 1.03, 1.05], [0.2, 1.11, 1.25], [0.45, 1.29, 1.82], [0.8, 1.67, 5], [0.95, 1.9, 20]];
  for (const [p, twice, gone] of table) {
    assert.equal(Number(speedup(p, 2).toFixed(2)), twice);
    assert.equal(Number(speedup(p, Infinity).toFixed(2)), gone);
  }
});

test("breakdown: no single step makes the whole twice as fast", () => {
  for (const s of ["price", "stock", "tax", "render"] as const) assert.ok(limit(START, s) > 100);
});

test("breakdown: guided scenarios reach their goals", () => {
  const s = play(init(), { type: "factor", step: "price", factor: 10 }, { type: "clear" }, { type: "factor", step: "tax", factor: 0 }, { type: "factor", step: "render", factor: 2 }, { type: "time", step: "stock", ms: 300 });
  assert.deepEqual(s.goals, { small: true, one: true, limit: true, twice: true, own: true });
  assert.equal(step(s, { type: "time", step: "tax", ms: NaN }).times.tax, 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
