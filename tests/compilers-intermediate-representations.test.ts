import { test } from "node:test";
import assert from "node:assert/strict";
import { LANGS, MACHINES, answer, emit, init, instructions, lower, reuse, step, stepsOf, wanted, worksDirect, worksMiddle, type Action, type Expr, type State } from "../src/playgrounds/compilers-intermediate-representations/model.ts";

const play = (s: State, ...as: Action[]) => as.reduce(step, s);
const value = (x: Expr, env: Record<string, number>): number => {
  if (typeof x === "number") return x;
  if (typeof x === "string") return env[x];
  const a = value(x.l, env), b = value(x.r, env);
  return x.op === "+" ? a + b : x.op === "-" ? a - b : a * b;
};

test("each step has one operation and a new name", () => {
  for (const l of LANGS) {
    const names = lower(l.tree).map((s) => s.name);
    assert.equal(new Set(names).size, names.length);
  }
  assert.deepEqual(lower(LANGS[0].tree).map((s) => `${s.name} = ${s.a} ${s.op} ${s.b}`),
    ["t1 = price + tax", "t2 = t1 * qty", "t3 = price + tax", "t4 = t3 * free", "t5 = t2 - t4"]);
});

test("the printed tree is the tree", () => {
  for (const l of LANGS) {
    const direct = new Function(...Object.keys(l.inputs), `return ${l.source}`)(...Object.values(l.inputs));
    assert.equal(value(l.tree, l.inputs), direct, l.id);
  }
});

test("every machine computes the formula, with and without the pass", () => {
  for (const l of LANGS) for (const m of MACHINES) for (const pass of [false, true]) {
    assert.equal(answer(l.id, m.id, pass), value(l.tree, l.inputs), `${l.id} on ${m.id}`);
  }
});

test("the pass drops the repeated step and leaves other rules alone", () => {
  assert.deepEqual(LANGS.map((l) => lower(l.tree).length - reuse(lower(l.tree)).length), [1, 0, 1, 0]);
  assert.deepEqual(reuse(lower(LANGS[0].tree)).map((s) => s.a), ["price", "t1", "t1", "t2"]);
});

test("a fourth machine costs three translators or one back end", () => {
  let s = play(init(), { type: "machine" });
  assert.equal(wanted(s), 12);
  assert.equal(worksDirect(s), 9);
  s = play(s, { type: "back", m: "riscv" });
  assert.equal(worksMiddle(s), 12);
  assert.equal(s.goals.machine, false);
  s = play(s, { type: "pair", l: "price", m: "riscv" }, { type: "pair", l: "alert", m: "riscv" }, { type: "pair", l: "payout", m: "riscv" });
  assert.deepEqual([s.direct, s.middle, s.goals.machine], [3, 1, true]);
});

test("then a fourth language costs four translators or one front end", () => {
  const s = play(init(), { type: "machine" }, { type: "back", m: "riscv" }, { type: "language" }, { type: "front", l: "quota" });
  assert.deepEqual([worksMiddle(s), s.middle, wanted(s) - 9], [16, 1, 7]);
});

test("the first pair is dearer with a form in the middle", () => {
  let s = play(init(), { type: "empty" }, { type: "pair", l: "price", m: "x86" }, { type: "front", l: "price" });
  assert.deepEqual([worksDirect(s), worksMiddle(s)], [1, 0]);
  s = step(s, { type: "back", m: "x86" });
  assert.deepEqual([s.direct, s.middle, worksMiddle(s), s.goals.first], [1, 2, 1, true]);
});

test("finding the repeat once shortens the code on every machine", () => {
  let s = step(init(), { type: "step", i: 1 });
  assert.match(s.note!, /No step above t2/);
  s = step(s, { type: "step", i: 0 });
  assert.match(s.note!, /first of the two/);
  assert.equal(s.pass, false);
  s = step(s, { type: "step", i: 2 });
  assert.ok(s.pass && s.goals.repeat);
  assert.equal(instructions(s, false), 154);
  assert.equal(instructions(s, true), 132);
  assert.equal(emit(stepsOf("price", true), "x86").length, 12);
});

test("reset goes back to the start", () => {
  assert.deepEqual(play(init(), { type: "empty" }, { type: "reset" }), init());
});
