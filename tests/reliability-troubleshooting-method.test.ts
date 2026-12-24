import { test } from "node:test";
import assert from "node:assert/strict";
import { CAUSES, HABIT, MAX_CHECKS, QUESTIONS, average, bestQuestion, challengeDone, halving, init, leftOf, oneByOne, splitOf, step, type Action, type State } from "../src/playgrounds/reliability-troubleshooting-method/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const ask = (id: string): Action => ({ type: "ask", id });
const check = (id: string): Action => ({ type: "check", id });
const start = () => play(init(), { type: "predict", value: "4" }, { type: "start" });

test("troubleshooting: the five questions tell all twelve causes apart", () => {
  const seen = new Set(CAUSES.map((c) => QUESTIONS.map((q) => q.test(c)).join()));
  assert.equal(seen.size, CAUSES.length);
  assert.deepEqual([...HABIT].sort(), CAUSES.map((c) => c.id).sort());
});

test("troubleshooting: halving needs at most 4 checks, one at a time needs 8 on average", () => {
  for (const c of CAUSES) assert.ok(halving(c.id).checks <= 4);
  assert.ok(Math.abs(average((id) => halving(id).checks) - 3.33) < 0.01);
  assert.equal(average(oneByOne), 8);
  assert.ok(Math.abs(average((id) => (oneByOne(id) <= MAX_CHECKS ? 1 : 0)) - 1 / 3) < 1e-9);
});

test("troubleshooting: what changed holds two thirds of the chance in a third of the causes", () => {
  const s = splitOf(QUESTIONS[0], CAUSES);
  assert.deepEqual([s.yes, s.no], [4, 8]);
  assert.ok(Math.abs(s.chance - 2 / 3) < 1e-9);
});

test("troubleshooting: five favourites leave the first incident unsolved", () => {
  const s = play(start(), check("db"), check("card"), check("fraud"), check("pool"), check("release"));
  assert.equal(s.status, "late");
  assert.equal(s.left.length, 7);
  assert.equal(play(s, ask("change")), s, "no more checks after time is up");
});

test("troubleshooting: starting from what changed solves the first incident in three", () => {
  const s = play(start(), ask("change"), ask("shape"), ask("checkout"));
  assert.deepEqual(s.checks.map((c) => c.after), [4, 2, 1]);
  assert.equal(s.status, "found");
  assert.deepEqual(s.left, ["flag"]);
});

test("troubleshooting: a question with a known answer removes nothing and still costs a check", () => {
  let s = play(start(), { type: "incident", n: 1 }, ask("gateway"));
  assert.equal(s.left.length, 4);
  assert.equal(splitOf(QUESTIONS[2], leftOf(s)).yes, 0);
  s = play(s, ask("checkout"));
  assert.equal(s.checks[1].before, s.checks[1].after);
  assert.ok(challengeDone(s, "wasted"));
  assert.notEqual(bestQuestion(leftOf(s))?.id, "checkout");
});

test("troubleshooting: the challenges can be completed, and reset clears them", () => {
  let s = play(start(), ask("change"), ask("shape"), ask("checkout"), { type: "incident", n: 1 }, ask("change"), ask("gateway"), ask("shape"));
  assert.equal(s.status, "found");
  assert.ok(challengeDone(s, "all") && !challengeDone(s, "lucky"));
  s = play(s, { type: "incident", n: 2 }, check("db"));
  assert.equal(s.checks.length, 1);
  assert.ok(challengeDone(s, "lucky"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
