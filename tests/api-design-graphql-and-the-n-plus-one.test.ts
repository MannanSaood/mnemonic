import { test } from "node:test";
import assert from "node:assert/strict";
import { init, queryText, result, step, type Action, type State } from "../src/playgrounds/api-design-graphql-and-the-n-plus-one/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const courier: Action = { type: "toggle", field: "courier" }, batch: Action = { type: "toggle", field: "batch" };

test("graphql: one more field turns 2 queries into 22, and batching into 3", () => {
  assert.equal(result(init()).queries, 2);
  const s = run(init(), courier);
  assert.deepEqual([result(s).queries, s.seen, result(run(s, batch)).queries], [22, true, 3]);
  assert.equal(result(run(s, batch, { type: "first", value: 50 })).queries, 3);
});
test("graphql: batching keeps a deep query at a few queries, not its answer small", () => {
  const r = result(run(init(), batch, { type: "deep", value: 2 }));
  assert.equal(r.orders, 20 + 400 + 8000);
  assert.equal(r.queries, 6);
  assert.equal(result(run(init(), courier, batch, { type: "deep", value: 2 })).queries, 9);
});
test("graphql: a limit of 1,000 refuses the deep query and lets the screen pass", () => {
  const limit: Action = { type: "limit", value: 1000 };
  const deep = result(run(init(), courier, batch, { type: "deep", value: 2 }, limit));
  assert.deepEqual([deep.refused, deep.queries], [true, 0]);
  assert.equal(result(run(init(), courier, { type: "toggle", field: "items" }, limit)).refused, false);
});
test("graphql: the query text nests as deep as chosen", () => {
  assert.equal(queryText(run(init(), { type: "deep", value: 2 })).split("orders(first").length - 1, 3);
});
