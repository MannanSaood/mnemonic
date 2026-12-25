import { test } from "node:test";
import assert from "node:assert/strict";
import { enough, init, result, step, time, type Action, type State } from "../src/playgrounds/data-engineering-operational-and-analytical/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("two-kinds: a yearly report in a sale makes a checkout eight times slower", () => {
  const s = run(init(), { type: "guess", value: "same" }, { type: "run", place: "live" });
  const r = result(s, "live");
  assert.equal(r.normal, 100);
  assert.equal(r.checkout, 800);
  assert.equal(time(r.seconds), "12 min");
  assert.equal(r.ok, false);
  assert.equal(s.revealed, true);
  assert.equal(step(s, { type: "guess", value: "eight" }).guess, "same");
});
test("two-kinds: 20 million orders fit a replica, 50 million need the warehouse", () => {
  assert.equal(enough(init()), "replica");
  const big = run(init(), { type: "size", value: 5 });
  assert.equal(enough(big), "warehouse");
  assert.equal(result(big, "live").shopOk, false);
});
test("two-kinds: the small fresh question runs on the live database, and the warehouse is too old", () => {
  const s = run(init(), { type: "question", value: "tonight" });
  assert.equal(enough(s), "live");
  assert.equal(result(s, "warehouse").ageOk, false);
  assert.equal(result(s, "live").seconds < 3, true);
});
test("two-kinds: a small table on a quiet day does not need a second machine for long", () => {
  const s = run(init(), { type: "size", value: 0 }, { type: "sale", on: false });
  assert.equal(Math.round(result(s, "live").seconds), 15);
  assert.equal(enough(s), "replica");
  assert.equal(run(s, { type: "size", value: 99 }).size, 7);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
