import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_ORDERS, and, eq, init, kept, not, or, step, summary, verdicts, why, type Action, type State } from "../src/playgrounds/databases-null-and-three-valued-logic/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const found = (s: State) => kept(s.orders, s.query);

test("null: SQL's truth tables", () => {
  assert.equal(eq(null, null), "unknown");
  assert.equal(eq(1, null), "unknown");
  assert.equal(not("unknown"), "unknown");
  assert.equal(and(["true", "unknown"]), "unknown");
  assert.equal(and(["false", "unknown"]), "false");
  assert.equal(or(["true", "unknown"]), "true");
  assert.equal(or(["false", "unknown"]), "unknown");
  assert.equal(and([]), "true");
  assert.equal(or([]), "false");
});

test("null: one guest order empties the NOT IN result", () => {
  const before = init();
  assert.deepEqual(found(before), [102, 104]);
  assert.equal(before.seen, false);
  const s = run(before, { type: "guess", guess: "none" }, { type: "guest" });
  assert.deepEqual(found(s), []);
  assert.equal(s.seen, true);
  assert.deepEqual(verdicts(s.orders, "notin").map((v) => v.result), ["false", "unknown", "false", "unknown"]);
  assert.match(why(s), /2 customers end as unknown/);
});

test("null: NOT EXISTS and a filtered list still find both customers", () => {
  const s = run(init(), { type: "guest" }, { type: "query", query: "notexists" });
  assert.deepEqual(found(s), [102, 104]);
  assert.deepEqual(found(step(s, { type: "query", query: "filtered" })), [102, 104]);
  assert.match(summary(s)!, /1 has no customer\. NOT IN found nobody\. NOT EXISTS found 102 and 104/);
});

test("null: filling in the guest's customer makes the answer knowable", () => {
  const s = run(init(), { type: "guest" }, { type: "identify", id: 3 });
  assert.deepEqual(found(s), [102]); // the guest was 104
  assert.match(summary(s)!, /agree/);
});

test("null: IN hides the problem, because one true is enough", () => {
  const s = run(init(), { type: "guest" }, { type: "query", query: "in" });
  assert.deepEqual(found(s), [101, 103]);
});

test("null: an empty list keeps everyone, limits hold, prediction freezes, reset", () => {
  let s = run(init(), { type: "remove", id: 1 }, { type: "remove", id: 2 });
  assert.deepEqual(found(s), [101, 102, 103, 104]);
  assert.match(why(s), /empty/);
  for (let i = 0; i < 9; i++) s = step(s, { type: "guest" });
  assert.equal(s.orders.length, MAX_ORDERS);
  assert.equal(step(s, { type: "guess", guess: "one" }).guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
