import { test } from "node:test";
import assert from "node:assert/strict";
import { ask, averages, firstCome, init, move, step, wouldMove, type Action, type State } from "../src/playgrounds/math-for-cs-matching-and-stable-assignment/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());

test("stable assignment: first come leaves a pair that would move", () => {
  assert.deepEqual(firstCome(), [3, 0, 2, 1]);
  assert.deepEqual(wouldMove(firstCome()), [[2, 0]]);
});

test("stable assignment: letting them move creates a new pair", () => {
  const after = move(firstCome(), [2, 0]);
  assert.deepEqual([...after].sort(), [0, 1, 2, 3]);
  assert.ok(wouldMove(after).length > 0);
});

test("stable assignment: both sides reach a stable result, and the askers do better", () => {
  const t = ask("tenants").match, c = ask("clusters").match;
  assert.deepEqual(t, [3, 1, 0, 2]);
  assert.deepEqual(c, [0, 2, 3, 1]);
  assert.deepEqual([wouldMove(t), wouldMove(c)], [[], []]);
  assert.deepEqual(averages(t), { tenants: 1.25, clusters: 3.75 });
  assert.deepEqual(averages(c), { tenants: 3.5, clusters: 1.25 });
});

test("stable assignment: nobody asks the same partner twice", () => {
  for (const side of ["tenants", "clusters"] as const) {
    const q = ask(side).questions;
    assert.equal(new Set(q.map((x) => `${x.asker}-${x.asked}`)).size, q.length);
    assert.ok(q.length <= 16);
  }
});

test("stable assignment: the prediction is revealed after both sides have asked", () => {
  const s = run({ type: "ask", side: "tenants" }, { type: "next" }, { type: "finish" });
  assert.equal(s.how, "tenants");
  assert.equal(s.revealed, false);
  assert.equal([{ type: "ask", side: "clusters" }, { type: "finish" }].reduce((x, a) => step(x, a as Action), s).revealed, true);
});
