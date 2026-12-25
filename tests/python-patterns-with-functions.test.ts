import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, ORDERS, WAYS, best, deploy, init, silent, step, summary, type Action, type State } from "../src/playgrounds/python-patterns-with-functions/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const go: Action = { type: "deploy" };

test("python-patterns-with-functions: scenario, a decorator without the import is green and wrong", () => {
  const s = play(init(), { type: "guess", guess: "full" }, go);
  assert.ok(s.revealed);
  assert.ok(s.last!.green);
  assert.deepEqual(s.last!.shop.discounts, [0, 800, 1500]);
  assert.equal(s.last!.overcharged, 4000 + 800 + 4500);
  assert.ok(met(s, "silent"));
  assert.equal(summary(s), null);
});

test("python-patterns-with-functions: scenario, the list turns the same mistake red", () => {
  const s = play(init(), go, { type: "way", way: "list" }, go);
  assert.equal(s.last!.green, false);
  assert.ok(met(s, "red"));
  assert.deepEqual(summary(s), { deploys: 2, silent: 1, cents: 9300 });
});

test("python-patterns-with-functions: scenario, the loader needs only the right folder", () => {
  let s = play(init(), { type: "way", way: "loader" }, { type: "wire" }, go);
  assert.equal(s.last!.overcharged, 0);
  assert.ok(met(s, "right"));
  s = play(s, { type: "wire" }, go);
  assert.ok(silent(s.last!));
});

test("python-patterns-with-functions: the line in place works in every way", () => {
  for (const w of WAYS) {
    const d = deploy(w, true);
    assert.ok(d.green);
    assert.deepEqual(d.shop.discounts, [4000, 1600, 6000]);
  }
  assert.equal(best([], ORDERS[0]), 0);
});

test("python-patterns-with-functions: choices clear the result, repeated deploys count once, reset clears", () => {
  const s = play(init(), go, go);
  assert.equal(s.runs.length, 1);
  assert.equal(play(s, { type: "wire" }).last, null);
  assert.equal(play(s, { type: "way", way: "decorator" }).last, s.last);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
