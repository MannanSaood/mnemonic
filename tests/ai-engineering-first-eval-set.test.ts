import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMOS, KINDS, REPEATS, TRUE_A, TRUE_B, evaluate, init, margin, repeat, step, sure } from "../src/playgrounds/ai-engineering-first-eval-set/model.ts";

test("eval set: prompt B is truly better by six points, and the three demos point to A", () => {
  assert.ok(Math.abs(TRUE_A - 0.785) < 1e-9 && Math.abs(TRUE_B - 0.845) < 1e-9);
  assert.ok(Math.abs(KINDS.reduce((n, k) => n + k.share, 0) - 1) < 1e-9);
  assert.ok(DEMOS.filter((d) => d.a).length > DEMOS.filter((d) => d.b).length);
});

test("eval set: 80% on 50 cases means about 69% to 91%", () => {
  assert.ok(Math.abs(margin(40, 50) - 0.111) < 0.001);
});

test("eval set: a run is consistent with itself", () => {
  const r = evaluate(200, 3);
  assert.equal(r.b - r.a, r.fixed - r.broken);
  assert.equal(r.kinds.reduce((n, k) => n + k.n, 0), 200);
});

test("eval set: the worse prompt often wins on 50 cases and almost never on 1,000", () => {
  const small = repeat(50, 7), big = repeat(1000, 7);
  assert.ok(small.wrong + small.ties > 0.15 * REPEATS, `${small.wrong} ${small.ties}`);
  assert.equal(big.wrong, 0);
  assert.ok(big.sureRight > 0.9 * REPEATS);
  assert.ok(small.sureRight < 0.35 * REPEATS);
});

test("eval set: the disagreement rule needs a clear lead", () => {
  assert.equal(sure({ fixed: 3, broken: 1 }), false);
  assert.equal(sure({ fixed: 14, broken: 2 }), true);
});

test("eval set: the reader's path works", () => {
  let s = step(init(), { type: "guess", value: "a" });
  s = step(s, { type: "run" }); s = step(s, { type: "repeat" }); s = step(s, { type: "size", n: 1000 });
  assert.deepEqual(s.sizes, [50, 1000]);
  assert.equal(s.run!.n, 1000);
});
