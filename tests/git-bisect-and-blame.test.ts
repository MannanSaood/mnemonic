import { test } from "node:test";
import assert from "node:assert/strict";
import { CULPRIT, found, init, next, step, testsFor, type Action, type State } from "../src/playgrounds/git-bisect-and-blame/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("bisect: each test halves what is left", () => {
  const s = run(init(), { type: "policy", value: "skip" });
  assert.equal(next(s), 500);
  assert.equal(testsFor(1000), 10);
  assert.equal(testsFor(10000), 14);
});

test("bisect: a broken build counted as bad names an innocent commit", () => {
  const s = run(init(), { type: "finish" });
  assert.equal(found(s), 500);
  assert.ok(s.tries.length <= 10);
});

test("bisect: skipping costs a few tests and finds the culprit", () => {
  const s = run(init(), { type: "policy", value: "skip" }, { type: "finish" });
  assert.equal(found(s), CULPRIT);
  assert.ok(s.tries.length >= 10 && s.tries.length <= 14, String(s.tries.length));
  assert.equal(next(s), null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
