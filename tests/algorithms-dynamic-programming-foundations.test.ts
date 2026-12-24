import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEMAND, MONTHS, TERM, allStored, breaksRule, byBoth, callTree, calls, growth, init, layout, note, plainTree, planText, questions, step, summary, treeOf, walk,
  type Action, type State,
} from "../src/playgrounds/algorithms-dynamic-programming-foundations/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

/** Try every plan outright, as an independent check. */
function brute(maxTerms: number): number {
  let best = Infinity;
  const go = (m: number, cost: number, terms: number) => {
    if (m === MONTHS) { best = Math.min(best, cost); return; }
    go(m + 1, cost + DEMAND[m], terms);
    if (m + TERM.months <= MONTHS && terms < maxTerms) go(m + TERM.months, cost + TERM.price, terms + 1);
  };
  go(0, 0, 0);
  return best;
}

test("dp: the plain tree has 27 calls, 8 questions and the right cost", () => {
  const t = plainTree(false);
  assert.equal(calls(t), 27);
  assert.equal(t.cost, brute(99));
  assert.equal(t.cost, 39);
  const q = questions(init());
  assert.equal(q.length, 8);
  assert.equal(q.reduce((s, x) => s + x.asked, 0), 27);
});

test("dp: remembering any set of answers never changes the cost and never adds calls", () => {
  for (let mask = 0; mask < 256; mask++) {
    const t = callTree(false, String, (k) => ((mask >> Number(k)) & 1) === 1);
    assert.equal(t.cost, 39);
    assert.ok(calls(t) <= 27 && calls(t) >= 13);
  }
});

test("dp: one answer collapses the branches below its repeats, and all of them leave 13 calls", () => {
  let s = step(init(), { type: "toggle", key: "3" });
  assert.equal(calls(treeOf(s)), 20);
  assert.match(note(s), /from month 4 on.*7 calls below them disappeared/);
  s = step(s, { type: "all" });
  assert.equal(calls(treeOf(s)), 13);
  assert.equal(walk(treeOf(s)).filter((n) => n.cached).length, 5);
  assert.ok(s.revealed && allStored(s));
  assert.match(summary(s), /from 27 calls to 13: 8 answers worked out once, and 5 lookups.*\$39k.*18,559 calls against 47.*18 billion against 119/);
});

test("dp: asked once saves nothing, and forgetting restores the tree", () => {
  let s = step(init(), { type: "toggle", key: "1" });
  assert.match(note(s), /asked only once/);
  s = step(s, { type: "toggle", key: "1" });
  assert.equal(calls(treeOf(s)), 27);
  assert.match(note(s), /Forgot/);
});

test("dp: with one term allowed, the month alone is too short a name", () => {
  const rule = step(init(), { type: "rule", on: true });
  assert.equal(treeOf(rule).cost, brute(1));
  assert.equal(treeOf(rule).cost, 42);
  const bad = step(rule, { type: "all" });
  assert.ok(breaksRule(bad));
  assert.equal(treeOf(bad).cost, 39);
  assert.match(summary(bad), /the answer is wrong. It bought 2 terms/);
  const good = step(bad, { type: "naming", naming: "both" });
  assert.ok(allStored(good) && !breaksRule(good));
  assert.equal(treeOf(good).cost, 42);
  assert.equal(calls(treeOf(good)), 17);
  assert.match(summary(good), /13 questions instead of 8, and 17 calls instead of 23/);
  assert.equal(callTree(true, byBoth, () => false).cost, 42);
});

test("dp: the growth table matches the real trees", () => {
  assert.deepEqual(growth(MONTHS), { plain: 27, states: 8, stored: 13 });
  assert.equal(growth(24).plain, 18_559);
});

test("dp: the layout keeps boxes apart and parents above children", () => {
  for (const s of [init(), step(init(), { type: "all" }), step(init(), { type: "rule", on: true })]) {
    const { spots, leaves } = layout(treeOf(s));
    assert.ok(leaves <= 9);
    const taken = spots.map((p) => `${p.depth}:${p.x}`);
    assert.equal(new Set(taken).size, spots.length);
    for (const p of spots) for (const q of spots) if (p !== q && p.depth === q.depth) assert.ok(Math.abs(p.x - q.x) >= 1, `${p.path} ${q.path}`);
  }
});

test("dp: plan text, guards, prediction lock and reset", () => {
  assert.equal(planText(treeOf(init()).plan), "term for months 1 to 3, month 4 on demand, term for months 5 to 7");
  assert.equal(step(init(), { type: "toggle", key: "99" }).stored.length, 0);
  assert.equal(step(init(), { type: "naming", naming: "both" }).naming, "month");
  const s = run(init(), { type: "predict", value: "27" }, { type: "all" }, { type: "predict", value: "8" });
  assert.equal(s.prediction, "27");
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.equal(summary(init()), "");
});
