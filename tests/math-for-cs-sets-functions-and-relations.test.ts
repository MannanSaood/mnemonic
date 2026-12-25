import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  IDS, ORDERS, counts, gap, init, key, mistakes, refunds, same, step, type Action, type Setup, type State,
} from "../src/playgrounds/math-for-cs-sets-functions-and-relations/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const base: Setup = { rule: "window", b: 4, missing: false, own: false };

t("relations: the 5 second rule depends on the order", () => {
  assert.equal(ORDERS.length, 24);
  assert.deepEqual(refunds(["A", "B", "C", "D"], base), ["B"]);
  assert.deepEqual(refunds(["B", "A", "C", "D"], base), ["A", "C"]);
  assert.deepEqual(counts(base), { min: 1, max: 2 });
  assert.equal(ORDERS.filter((o) => refunds(o, base).length === 2).length, 8);
  assert.deepEqual(gap(base), ["A", "B", "C"]);
});

t("relations: an equivalence relation gives one count in every order", () => {
  for (const rule of ["window", "slot", "chain", "attempt"] as const) for (let b = 0; b <= 12; b++) for (const missing of [false, true]) for (const own of [false, true]) {
    const s = { rule, b, missing, own }, c = counts(s);
    for (const x of IDS) {
      assert.ok(same(x, x, s));
      for (const y of IDS) assert.equal(same(x, y, s), same(y, x, s));
    }
    if (rule !== "window") assert.equal(gap(s), null);
    if (!gap(s)) assert.equal(c.min, c.max, JSON.stringify(s));
  }
});

t("relations: each repair has its own weak spot", () => {
  assert.deepEqual(mistakes({ ...base, rule: "slot" }), { merged: [], split: [] });
  assert.deepEqual(mistakes({ ...base, rule: "slot", b: 6 }), { merged: [["B", "C"]], split: [["A", "B"]] });
  assert.deepEqual(counts({ ...base, rule: "chain" }), { min: 2, max: 2 });
  const attempt: Setup = { ...base, rule: "attempt" };
  assert.deepEqual(mistakes(attempt), { merged: [], split: [] });
  assert.deepEqual(mistakes({ ...attempt, missing: true }).merged, [["C", "D"]]);
  assert.equal(key("C", { ...attempt, missing: true }), key("D", { ...attempt, missing: true }));
  assert.deepEqual(mistakes({ ...attempt, missing: true, own: true }), { merged: [], split: [] });
  for (let b = 0; b <= 12; b++) assert.deepEqual(counts({ ...attempt, b }), { min: 1, max: 1 });
});

t("relations: the guided path", () => {
  let s = play(init(), { type: "predict", value: "one" }, { type: "feed", id: "A" }, { type: "feed", id: "A" });
  assert.deepEqual(s.order, ["A"]);
  s = play(s, { type: "order", value: ["A", "B", "C", "D"] });
  assert.ok(!s.revealed);
  s = play(s, { type: "order", value: ["B", "A", "C", "D"] });
  assert.ok(s.revealed && s.done.both);
  s = play(s, { type: "rule", value: "slot" });
  assert.ok(!s.done.split);
  s = play(s, { type: "b", value: 6 });
  assert.ok(s.done.split);
  s = play(s, { type: "rule", value: "attempt" }, { type: "missing" });
  assert.ok(s.done.empty && !s.done.right);
  s = play(s, { type: "own" });
  assert.ok(Object.values(s.done).every(Boolean));
  assert.deepEqual(play(s, { type: "reset" }), init());
});
