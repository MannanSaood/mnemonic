import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_INSIDE, ALL_OWN, costs, init, phonesOf, shapes, step, summary, type Action, type State } from "../src/playgrounds/databases-document-vs-relational/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("documents: opening stays cheap, the copied number gets dearer with every order", () => {
  assert.deepEqual(costs(ALL_INSIDE, 6), { open: 1, phone: 4, report: 6 });
  assert.deepEqual(costs(ALL_INSIDE, 60000), { open: 1, phone: 40000, report: 60000 });
  assert.deepEqual(costs(ALL_OWN, 60000), { open: 5, phone: 1, report: 20000 });
  const s = run(init(), { type: "guess", guess: "phone" }, { type: "open" });
  assert.equal(s.revealed, false);
  const t = run(s, { type: "phone" });
  assert.equal(t.revealed, true);
  assert.deepEqual(phonesOf(t, "Northbound"), ["555-0111"]);
  assert.match(t.said, /4 documents had a copy/);
  assert.match(summary(t)!, /writes 4 for 6 orders and 40,000 for 60,000/);
});

test("documents: a crash halfway leaves two numbers, unless the carrier has its own row", () => {
  const s = run(init(), { type: "phoneCrash" });
  assert.equal(phonesOf(s, "Northbound").length, 2);
  assert.match(summary(s)!, /two numbers for Northbound/);
  const t = run(init(), { type: "place", part: "carrier", place: "own" }, { type: "phoneCrash" });
  assert.deepEqual(phonesOf(t, "Northbound"), ["555-0111"]);
});

test("documents: lines inside and the carrier outside is the middle way", () => {
  const s = run(init(), { type: "place", part: "carrier", place: "own" });
  assert.deepEqual(costs(s.design, 60000), { open: 2, phone: 1, report: 60000 });
});

test("documents: after a rename the report is wrong without any error, until it knows both names", () => {
  let s = run(init(), { type: "report" });
  assert.deepEqual(s.report, { counted: 3, real: 3 });
  s = run(s, { type: "release" }, { type: "order" }, { type: "report" });
  assert.deepEqual(shapes(s), ["qty", "units"]);
  assert.deepEqual(s.report, { counted: 1, real: 4 });
  assert.match(summary(s)!, /2 shapes/);
  s = run(s, { type: "reader", reader: "both" }, { type: "report" });
  assert.deepEqual(s.report, { counted: 4, real: 4 });
});

test("documents: in a table of their own, all lines get the new name at once", () => {
  const s = run(init(), { type: "place", part: "lines", place: "own" }, { type: "release" }, { type: "order" }, { type: "report" });
  assert.deepEqual(shapes(s), ["units"]);
  assert.deepEqual(s.report, { counted: 4, real: 4 });
});

test("documents: repeated actions change nothing, and reset starts over", () => {
  const s = run(init(), { type: "release" });
  assert.equal(run(s, { type: "release" }), s);
  assert.equal(run(s, { type: "place", part: "lines", place: "inside" }), s);
  assert.equal(summary(init()), null);
  assert.deepEqual(run(s, { type: "phone" }, { type: "reset" }), init());
});
