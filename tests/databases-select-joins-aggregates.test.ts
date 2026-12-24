import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, init, report, step, summary, truth, why, type Action, type State } from "../src/playgrounds/databases-select-joins-aggregates/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const now = (s: State) => report(s.orders, s.query, s.join);

test("select-joins-aggregates: joining items first inflates revenue and units", () => {
  const s = run(init(), { type: "guess", guess: "same" }, { type: "query", query: "join" });
  assert.deepEqual(truth(s.orders), { revenue: 300, units: 5, payments: 4 });
  assert.equal(now(s).revenue, 540); // 100 + 120 * 3 + 80
  assert.equal(now(s).units, 9); // 1 + 4 * 2
  assert.equal(now(s).rows.length, 8);
  assert.equal(answer(s.first!), "more");
  assert.match(summary(s)!, /\$240 too much/);
  assert.match(why(s), /^4 of the 8/);
});

test("select-joins-aggregates: DISTINCT drops a real instalment instead of the copies", () => {
  const s = run(init(), { type: "query", query: "distinct" });
  assert.equal(now(s).revenue, 240);
  assert.match(why(s), /1 real payment has/);
});

test("select-joins-aggregates: grouping first is right whatever the data", () => {
  let s = run(init(), { type: "query", query: "aggregate" });
  assert.equal(now(s).revenue, 300);
  assert.equal(now(s).units, 5);
  s = run(s, { type: "items", id: 502, by: 1 }, { type: "payments", id: 501, by: 1 }, { type: "items", id: 501, by: 1 });
  assert.equal(now(s).revenue, truth(s.orders).revenue);
  assert.equal(now(s).units, truth(s.orders).units);
});

test("select-joins-aggregates: an inner join drops the order with no items, grouped or not", () => {
  const s = run(init(), { type: "join", join: "inner" }, { type: "query", query: "aggregate" });
  assert.equal(now(s).revenue, 220);
  assert.deepEqual(now(s).dropped, [503]);
  assert.match(why(s), /dropped order 503/);
});

test("select-joins-aggregates: with one item per order the broken query looks right", () => {
  const s = run(init(), { type: "items", id: 502, by: -1 }, { type: "items", id: 502, by: -1 }, { type: "query", query: "join" });
  assert.equal(now(s).revenue, 300);
  assert.equal(answer(s.first!), "same");
  assert.match(why(s), /units are not/); // two payments still repeat the one item
  assert.match(why(run(s, { type: "payments", id: 502, by: -1 })), /tested on/);
});

test("select-joins-aggregates: limits, frozen prediction and reset", () => {
  let s = run(init(), { type: "payments", id: 501, by: -1 }, { type: "items", id: 503, by: -1 });
  assert.deepEqual(s.orders, init().orders);
  s = run(s, { type: "query", query: "join" }, { type: "guess", guess: "less" });
  assert.equal(s.guess, null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
