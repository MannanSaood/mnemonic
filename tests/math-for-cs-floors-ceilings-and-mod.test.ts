import { test as t } from "node:test";
import assert from "node:assert/strict";
import { WIDTH, errors, init, quotient, remainder, step, windows, type Action, type State } from "../src/playgrounds/math-for-cs-floors-ceilings-and-mod/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const shown = (s: State) => windows(s).map((w) => w.shown);

t("floors: both roundings satisfy the division identity, only down keeps the remainder in range", () => {
  for (let a = -900; a < 900; a++) {
    for (const r of ["cut", "down"] as const) assert.equal(quotient(a, r) * WIDTH + remainder(a, r), a);
    assert.ok(remainder(a, "down") >= 0 && remainder(a, "down") < WIDTH);
    if (a >= 0 || a % WIDTH === 0) assert.equal(quotient(a, "cut"), quotient(a, "down"));
    else assert.equal(quotient(a, "cut"), quotient(a, "down") + 1);
  }
  assert.equal(quotient(-120, "cut"), 0);
  assert.equal(quotient(-120, "down"), -1);
  assert.equal(remainder(-120, "down"), 180);
});

t("floors: the ranges in the picture are the seconds that land there", () => {
  for (const rounding of ["cut", "down"] as const) for (const w of windows({ ...init(), before: true, rounding })) {
    for (let a = -1800; a < 1800; a++) assert.equal(quotient(a, rounding) === w.k, a >= w.from && a <= w.to, `${rounding} ${w.k} ${a}`);
  }
});

t("floors: the guided path", () => {
  let s = play(init(), { type: "predict", value: "flat" });
  assert.deepEqual(shown(s), [100, 100, 100, 100, 100, 100]);
  s = play(s, { type: "before" });
  assert.ok(s.revealed && s.done.spike);
  assert.deepEqual(shown(s), [1, 100, 100, 100, 100, 100, 199, 100, 100, 100, 100, 100]);
  s = play(s, { type: "truth", value: "better" });
  assert.deepEqual(shown(s), [1, 100, 100, 100, 100, 100, 149, 50, 50, 50, 50, 50]);
  assert.ok(s.done.backwards);
  s = play(s, { type: "rounding", value: "down" });
  assert.deepEqual(shown(s), [100, 100, 100, 100, 100, 100, 50, 50, 50, 50, 50, 50]);
  s = play(s, { type: "truth", value: "worse" });
  assert.deepEqual(shown(s).slice(5, 8), [100, 150, 150]);
  s = play(s, { type: "truth", value: "same" });
  assert.ok(s.done.flat);
  assert.ok(windows(s).every((w) => w.shown === 100 && w.shown === w.real));
  assert.equal(errors("same", true).length, 1200);
  assert.equal(play(s, { type: "at", value: 5000 }).at, 899);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
