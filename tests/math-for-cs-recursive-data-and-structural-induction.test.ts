import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  LEAVES, MAX_DEPTH, OPS, and, checks, count, depth, init, leaf, not, or, read, outline, render, run, step, survives, tooDeep,
  type Action, type Brackets, type Filter, type State,
} from "../src/playgrounds/math-for-cs-recursive-data-and-structural-induction/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const policies: Brackets[] = [false, true].flatMap((a) => [false, true].flatMap((o) => [false, true].map((n) => ({ and: a, or: o, not: n }))));
const none: Brackets = { and: false, or: false, not: false };
function grow(d: number): Filter[] {
  if (d === 0) return LEAVES.map(leaf);
  const below = grow(d - 1);
  return [...LEAVES.map(leaf), ...below.map(not), ...below.flatMap((a) => below.flatMap((b) => [and(a, b), or(a, b)]))];
}

t("structural induction: the pair checks agree with brute force on every filter two levels deep", () => {
  const all = grow(2);
  assert.equal(all.length, 1179);
  for (const b of policies) {
    const right = all.filter((f) => survives(f, b)).length;
    assert.deepEqual(count(2, b), { all: 1179, right }, JSON.stringify(b));
    if (checks(b).every((c) => c.ok)) assert.equal(right, 1179);
  }
});

t("structural induction: the numbers the lesson quotes", () => {
  assert.deepEqual([0, 1, 2, 3].map((d) => count(d, none).all), [3, 24, 1179, 2_781_264]);
  assert.equal(count(4, none).all.toPrecision(3), "1.55e+13");
  assert.equal(count(1, none).right, 24); // every filter with one operator is fine
  assert.deepEqual(checks(none).filter((c) => !c.ok).map((c) => `${c.parent}>${c.child}`), ["and>or", "not>and", "not>or"]);
  assert.equal(checks(none).length, 12);
});

t("structural induction: precedence is NOT, AND, OR", () => {
  assert.equal(outline(read("NOT merchant = 7 AND status = 'paid' OR status = 'refunded'")), "or(and(not(mine),paid),refunded)");
  assert.equal(outline(read("NOT NOT status = 'paid'")), "not(not(paid))");
  // The lesson's leak: one merchant, everything except paid or refunded, with the old renderer.
  const leaked = read("merchant = 7 AND NOT status = 'paid' OR status = 'refunded'");
  assert.equal(outline(leaked), "or(and(mine,not(paid)),refunded)");
});

t("structural induction: the guided path", () => {
  let s = play(init(), { type: "predict", value: "never" });
  assert.equal(run(s.filter, s.brackets).same, true);
  s = play(s, { type: "turn", kind: "or" });
  assert.equal(render(s.filter, s.brackets), "merchant = 7 AND status = 'paid' OR status = 'refunded'");
  assert.deepEqual(run(s.filter, s.brackets).leaked.map((o) => o.id), [203]);
  assert.ok(s.done.leak && !s.revealed);
  s = play(s, { type: "brackets", op: "or" });
  assert.equal(run(s.filter, s.brackets).same, true);
  assert.deepEqual(checks(s.brackets).filter((c) => !c.ok).map((c) => `${c.parent}>${c.child}`), ["not>and"]);
  s = play(s, { type: "pair", parent: "not", child: "and" });
  assert.equal(run(s.filter, s.brackets).same, false);
  s = play(s, { type: "brackets", op: "and" });
  assert.ok(s.revealed && s.done.proof && s.done.few);
  assert.equal(count(4, s.brackets).right, count(4, s.brackets).all);
  assert.deepEqual(play(s, { type: "reset" }), init());
});

t("structural induction: brackets on NOT alone fix nothing", () => {
  assert.equal(checks({ ...none, not: true }).filter((c) => !c.ok).length, 3);
});

t("structural induction: the builder stops at three levels and keeps parts", () => {
  let s = init();
  for (let i = 0; i < 6; i++) s = play(s, { type: "select", path: [] }, { type: "turn", kind: "not" });
  assert.ok(depth(s.filter) <= MAX_DEPTH);
  s = init();
  for (const kind of OPS) if (!tooDeep(s, kind)) s = play(s, { type: "turn", kind }, { type: "select", path: [...s.selected, 0] });
  assert.equal(depth(s.filter), MAX_DEPTH);
  assert.equal(tooDeep(s, "or"), true);
});
