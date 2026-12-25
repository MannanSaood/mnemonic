import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMENTS, init, plan, score, step, type Action, type State } from "../src/playgrounds/git-code-review/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("review: small parts land earlier and more faults are found, with the same reading", () => {
  const big = plan(1200, 1), small = plan(200, 1);
  assert.equal(big.reading, small.reading);
  assert.equal(big.last, small.last);
  assert.ok(small.first < big.first);
  assert.ok(small.missed < big.missed);
  assert.equal(small.found + small.missed, 24);
});

test("review: less free time means more waiting for the same reading", () => {
  assert.equal(plan(1200, 0.5).first, plan(1200, 1).first * 2);
});

test("review: comments are scored for faults let through and merges held up", () => {
  assert.deepEqual([...new Set(COMMENTS.map((c) => c.label))].sort(), ["idea", "must", "tool"]);
  const all = COMMENTS.map((c): Action => ({ type: "sort", id: c.id, label: "must" }));
  assert.deepEqual(score(run(init(), ...all)), { done: 10, right: 4, let: 0, stopped: 6 });
  const right = COMMENTS.map((c): Action => ({ type: "sort", id: c.id, label: c.label }));
  assert.equal(score(run(init(), ...right)).right, 10);
  assert.deepEqual(run(run(init(), ...right), { type: "reset" }), init());
});
