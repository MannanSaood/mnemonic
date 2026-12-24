import { test } from "node:test";
import assert from "node:assert/strict";
import { CUT_IDS, GOOD, QUESTION_IDS, cutsOf, init, keyOf, ranking, readFor, render, step, totalCost, type Action, type State } from "../src/playgrounds/code-craft-routines-worth-extracting/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const whole = cutsOf([]), good = cutsOf(GOOD), all = cutsOf(CUT_IDS);

test("routines: three good cuts beat both one function and cutting everything, at every jump price", () => {
  for (const j of [1, 3, 6]) {
    assert.equal(totalCost(good, j), ranking(j)[0].cost, `best at ${j}`);
    assert.ok(totalCost(good, j) < totalCost(whole, j));
    assert.ok(totalCost(good, j) < totalCost(all, j));
  }
});

test("routines: at a jump price of 3 the numbers are 78, 60 and 86", () => {
  assert.deepEqual([whole, good, all].map((c) => totalCost(c, 3)), [78, 60, 86]);
  assert.equal(ranking(3).length, 128);
  assert.equal(ranking(3)[0].key, "units+tiers+late");
});

test("routines: finding the late rule takes 16 lines in one function, 11 lines and a jump after the cut", () => {
  const a = readFor("grace", whole, 3), b = readFor("grace", good, 3);
  assert.deepEqual([a.lines, a.jumps, a.names], [16, 0, 11]);
  assert.deepEqual([b.lines, b.jumps, b.names], [11, 1, 7]);
});

test("routines: with everything cut, the total needs three jumps; with good cuts, none", () => {
  assert.equal(readFor("total", all, 3).jumps, 3);
  assert.equal(readFor("total", good, 3).jumps, 0);
});

test("routines: extraction does not help every question", () => {
  assert.ok(readFor("price", good, 3).cost > readFor("price", whole, 3).cost);
});

test("routines: vague names make a good cut worse than no cut", () => {
  assert.ok(totalCost(good, 1, true) > totalCost(whole, 1));
  assert.match(render(good, true)[0].lines.map((l) => l.text).join("\n"), /prepare\(usage, sub\)/);
});

test("routines: cutting through the middle of the loop costs more than leaving it alone", () => {
  for (const j of [1, 3, 6]) assert.ok(totalCost(cutsOf(["step"]), j) > totalCost(whole, j));
});

test("routines: every hollow cut added to the good ones raises the cost", () => {
  for (const id of ["base", "fee", "settle", "step"] as const) assert.ok(totalCost(cutsOf([...GOOD, id]), 3) > totalCost(good, 3), id);
});

test("routines: rendering keeps every statement exactly once", () => {
  const text = (c: typeof whole) => render(c).flatMap((f) => f.lines.map((l) => l.text)).filter((t) => /units \+=|left -=|owes =|creditCents, sub/.test(t)).sort();
  assert.deepEqual(text(all), text(whole));
  assert.equal(render(all).length, 8);
});

test("routines: actions track the cuts tried, and reset clears them", () => {
  const s = run(init(), { type: "toggle", id: "units" }, { type: "toggle", id: "units" }, { type: "preset", which: "everything" }, { type: "vague" }, { type: "jumpCost", value: 6 }, { type: "ask", id: "total" });
  assert.deepEqual(s.tried, ["whole", "units", CUT_IDS.join("+")]);
  assert.equal(keyOf(s.cuts), CUT_IDS.join("+"));
  assert.ok(s.vague && s.jumpCost === 6 && s.question === "total");
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.equal(QUESTION_IDS.length, 3);
});
