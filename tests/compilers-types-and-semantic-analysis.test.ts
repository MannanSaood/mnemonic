import { test } from "node:test";
import assert from "node:assert/strict";
import { FAULTS, check, formula, init, rule, saves, step, type Action, type LeafId, type State } from "../src/playgrounds/compilers-types-and-semantic-analysis/model.ts";

const play = (...a: Action[]) => a.reduce<State>(step, init());
const texts = (p: LeafId[], m: "stop" | "guess" | "error") => check(p, m).messages.map((x) => x.text);
const subsets = Array.from({ length: 2 ** FAULTS.length }, (_, n) => FAULTS.filter((_, i) => n & (1 << i)));

test("types: a correct formula gets a type at every node and no message", () => {
  assert.equal(formula([]), 'seats * price + setup > credit and region == "EU"');
  for (const m of ["stop", "guess", "error"] as const) {
    const r = check([], m);
    assert.equal(r.messages.length, 0);
    assert.equal(r.visits.length, 11);
    assert.deepEqual(r.visits.map((v) => v.type), ["Number", "Money", "Money", "Money", "Money", "Money", "Bool", "Text", "Text", "Bool", "Bool"]);
  }
});

test("types: rules decide what an operator gives", () => {
  assert.equal(rule("*", "Number", "Money"), "Money");
  assert.equal(rule("*", "Money", "Money"), null);
  assert.equal(rule("+", "Money", "Number"), null);
  assert.equal(rule("==", "Text", "Text"), "Bool");
});

test("types: one typo gives four messages when the checker guesses, one with Error", () => {
  assert.deepEqual(texts(["price"], "guess"), ["Unknown name prise", "+ does not work on Number and Money", "> does not work on Number and Money", "and does not work on Number and Bool"]);
  assert.deepEqual(texts(["price"], "error"), ["Unknown name prise"]);
  assert.equal(check(["price"], "stop").visits.length, 2);
});

test("types: Error never invents a message, and never stays silent about a wrong formula", () => {
  for (const p of subsets) {
    const r = check(p, "error");
    assert.ok(r.messages.every((m) => m.real), p.join());
    assert.equal(r.messages.length > 0, p.length > 0, p.join());
    assert.equal(check(p, "stop").messages.length, Math.min(1, p.length));
    assert.ok(saves(p, "error") <= saves(p, "stop"));
    assert.equal(saves(p, "stop"), p.length + 1);
  }
});

test("types: a guess can hide a real mistake as well as invent false ones", () => {
  const r = check(["price", "credit"], "guess");
  assert.deepEqual(r.messages.map((m) => m.real), [true, false]);
});

test("types: guided scenarios reach their goals", () => {
  let s = play({ type: "run" });
  assert.equal(s.goals.echo, true);
  assert.equal(s.echoed, true);
  s = step(step(s, { type: "mode", mode: "error" }), { type: "run" });
  assert.deepEqual(s.seen.error, { shown: 1, real: 1, saves: 2 });
  s = step(step(s, { type: "toggle", id: "literal" }), { type: "run" });
  assert.equal(s.goals.both, true);
  assert.equal(s.seen.guess, null);
  s = step(step(step(s, { type: "toggle", id: "literal" }), { type: "toggle", id: "setup" }), { type: "run" });
  assert.equal(s.goals.hidden, true);
  assert.deepEqual(s.seen.error, { shown: 1, real: 1, saves: 3 });
});

test("types: stepping equals running, and region cannot be broken", () => {
  let a = init();
  while (!a.done) a = step(a, { type: "step" });
  assert.deepEqual(a, play({ type: "run" }));
  assert.equal(step(a, { type: "step" }), a);
  assert.equal(step(a, { type: "toggle", id: "region" }), a);
});
