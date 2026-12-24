import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  execute, init, levels, ratio, seconds, shape, step, total, type Action, type Job, type State,
} from "../src/playgrounds/math-for-cs-recurrences/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const base: Job = { exp: 20, damage: "every", log: false, work: "scan", parts: 2 };
const N = 2 ** 20;

t("recurrences: the level sums match the real recursion", () => {
  for (const exp of [6, 8]) for (const damage of ["one", "every"] as const) for (const log of [false, true]) for (const work of ["scan", "stored"] as const) for (const parts of [2, 4] as const) {
    const j = { exp, damage, log, work, parts };
    assert.deepEqual(levels(j).map((l) => l.work), execute(j), JSON.stringify(j));
  }
});

t("recurrences: the numbers the lesson quotes", () => {
  assert.equal(total(base), 21 * N);
  assert.equal(Math.round(seconds(total(base))), 22);
  const logged = total({ ...base, log: true });
  assert.equal(logged, N * (2 * N - 1));
  assert.equal(Math.round(seconds(logged) / 86_400), 25);
  assert.equal(total({ ...base, damage: "one" }), 3 * N - 2);
  assert.equal(total({ ...base, damage: "one", log: true }), 41 * N);
  assert.equal(total({ ...base, damage: "one", work: "stored" }), 41);
  assert.equal(total({ ...base, work: "stored" }), 2 * N - 1);
  assert.equal(total({ ...base, parts: 4 }), 11 * N);
  assert.equal(total({ ...base, exp: 10 }), 11_264);
  assert.equal(total({ ...base, exp: 10, log: true }), 2_096_128);
});

t("recurrences: the ratio describes every step down after the first", () => {
  for (const damage of ["one", "every"] as const) for (const log of [false, true]) for (const work of ["scan", "stored"] as const) for (const parts of [2, 4] as const) {
    const j = { ...base, damage, log, work, parts }, w = levels(j).map((l) => l.work);
    for (let k = 2; k < w.length; k++) assert.equal(w[k] / w[k - 1], ratio(j));
  }
});

t("recurrences: the guided path", () => {
  let s = play(init(), { type: "predict", value: "double" });
  assert.equal(shape(s), "equal");
  s = play(s, { type: "log" });
  assert.ok(s.revealed && s.done.grows && !s.done.equal);
  assert.equal(shape(s), "grows");
  s = play(s, { type: "damage", value: "one" });
  assert.ok(s.done.equal && !s.done.shrinks);
  s = play(s, { type: "log" });
  assert.ok(s.done.shrinks && !s.done.few);
  s = play(s, { type: "work", value: "stored" });
  assert.ok(s.done.few);
  assert.equal(play(s, { type: "exp", value: 99 }).exp, 24);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
